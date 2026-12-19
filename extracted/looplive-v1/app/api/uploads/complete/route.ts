import { NextResponse } from 'next/server';
import { HeadObjectCommand } from '@aws-sdk/client-s3';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { getR2Client } from '@/lib/r2';
import { createSupabaseAdminClient } from '@/lib/supabase-admin';
export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {data:{user}} = await supabase.auth.getUser();
    if(!user) return NextResponse.json({error:'Unauthorized'},{status:401});
    const {videoId} = await request.json();
    const {data:video,error} = await supabase.from('videos').select('id,object_key,user_id').eq('id',videoId).eq('user_id',user.id).single();
    if(error||!video) return NextResponse.json({error:'Video not found'},{status:404});
    await getR2Client().send(new HeadObjectCommand({Bucket:process.env.R2_BUCKET!,Key:video.object_key}));
    const admin = createSupabaseAdminClient();
    const {error:updateError} = await admin.from('videos').update({status:'ready'}).eq('id',videoId).eq('user_id',user.id);
    if(updateError) throw updateError;
    return NextResponse.json({ok:true});
  } catch(e:any) { return NextResponse.json({error:e.message||'Upload completion failed'},{status:500}); }
}
