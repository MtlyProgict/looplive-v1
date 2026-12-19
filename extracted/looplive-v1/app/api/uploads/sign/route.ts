import { NextResponse } from 'next/server';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { getR2Client } from '@/lib/r2';
import { createSupabaseAdminClient } from '@/lib/supabase-admin';

const MAX_BYTES = 2 * 1024 * 1024 * 1024; // 2 GiB starter limit
const allowed = new Set(['video/mp4','video/quicktime','video/webm']);
export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {data:{user}} = await supabase.auth.getUser();
    if(!user) return NextResponse.json({error:'Unauthorized'},{status:401});
    const {filename,contentType,size} = await request.json();
    if(!allowed.has(contentType) || !Number.isFinite(size) || size<=0 || size>MAX_BYTES) return NextResponse.json({error:'Unsupported video type or file exceeds 2 GiB.'},{status:400});
    const safeName = String(filename||'video').replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,100);
    const objectKey = `${user.id}/${randomUUID()}-${safeName}`;
    const videoId = randomUUID();
    const admin = createSupabaseAdminClient();
    const {error:dbError} = await admin.from('videos').insert({id:videoId,user_id:user.id,title:safeName,object_key:objectKey,status:'uploading',content_type:contentType,size_bytes:size});
    if(dbError) throw dbError;
    const command = new PutObjectCommand({Bucket:process.env.R2_BUCKET!,Key:objectKey,ContentType:contentType});
    const uploadUrl = await getSignedUrl(getR2Client(),command,{expiresIn:900});
    return NextResponse.json({videoId,uploadUrl});
  } catch(e:any) { return NextResponse.json({error:e.message||'Upload setup failed'},{status:500}); }
}
