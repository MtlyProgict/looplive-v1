import { NextResponse } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { createSupabaseAdminClient } from '@/lib/supabase-admin';
import { getR2Client } from '@/lib/r2';
import { decryptSecret } from '@/lib/secrets';
import { workerRequest } from '@/lib/worker';

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {data:{user}} = await supabase.auth.getUser();
  if(!user) return NextResponse.json({error:'Unauthorized'},{status:401});
  let streamId: string|undefined;
  try {
    const {videoId,resolution='1280x720',fps=30,bitrate='2500k'} = await request.json();
    if(!['1920x1080','1280x720','854x480'].includes(resolution)||![25,30,60].includes(fps)||!['1500k','2500k','4000k','6000k'].includes(bitrate)) return NextResponse.json({error:'Invalid stream settings'},{status:400});
    const admin = createSupabaseAdminClient();
    const [{data:video,error:videoError},{data:dest,error:destError}] = await Promise.all([
      supabase.from('videos').select('id,object_key,title').eq('id',videoId).eq('user_id',user.id).eq('status','ready').single(),
      admin.from('stream_destinations').select('rtmp_url,key_ciphertext,key_iv,key_tag').eq('user_id',user.id).single()
    ]);
    if(videoError||!video) return NextResponse.json({error:'Choose one of your uploaded videos first.'},{status:400});
    if(destError||!dest) return NextResponse.json({error:'Save your RTMP destination first.'},{status:400});
    const {data:existing} = await supabase.from('streams').select('id').eq('user_id',user.id).in('status',['starting','live','stopping']).maybeSingle();
    if(existing) return NextResponse.json({error:'You already have an active stream. Stop it before starting another.'},{status:409});
    const {data:created,error:createError} = await admin.from('streams').insert({user_id:user.id,video_id:video.id,status:'starting',resolution,fps,bitrate}).select('id,status,video_id').single();
    if(createError) {
      if(createError.code==='23505') return NextResponse.json({error:'You already have an active stream.'},{status:409});
      throw createError;
    }
    streamId=created.id;
    const videoUrl = await getSignedUrl(getR2Client(),new GetObjectCommand({Bucket:process.env.R2_BUCKET!,Key:video.object_key}),{expiresIn:3600});
    const streamKey = decryptSecret({ciphertext:dest.key_ciphertext,iv:dest.key_iv,tag:dest.key_tag});
    await workerRequest('/start',{stream_id:streamId,video_url:videoUrl,rtmp_url:dest.rtmp_url,stream_key:streamKey,resolution,fps,bitrate});
    return NextResponse.json({stream:{...created,status:'starting'}});
  } catch(e:any) {
    if(streamId) await createSupabaseAdminClient().from('streams').update({status:'error',error_message:'Worker failed to start'}).eq('id',streamId).eq('user_id',user.id);
    return NextResponse.json({error:e.message||'Could not start stream'},{status:500});
  }
}
