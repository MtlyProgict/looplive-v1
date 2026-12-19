import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { encryptSecret } from '@/lib/secrets';
import { createSupabaseAdminClient } from '@/lib/supabase-admin';
export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {data:{user}} = await supabase.auth.getUser();
    if(!user) return NextResponse.json({error:'Unauthorized'},{status:401});
    const {rtmpUrl,streamKey} = await request.json();
    if(typeof rtmpUrl!=='string'||!/^rtmps?:\/\//i.test(rtmpUrl)||typeof streamKey!=='string'||streamKey.length<4||streamKey.length>512) return NextResponse.json({error:'Enter a valid RTMP URL and stream key.'},{status:400});
    const encrypted = encryptSecret(streamKey);
    const admin = createSupabaseAdminClient();
    const {error} = await admin.from('stream_destinations').upsert({user_id:user.id,rtmp_url:rtmpUrl.trim(),key_ciphertext:encrypted.ciphertext,key_iv:encrypted.iv,key_tag:encrypted.tag,updated_at:new Date().toISOString()},{onConflict:'user_id'});
    if(error) throw error;
    return NextResponse.json({ok:true});
  } catch(e:any) { return NextResponse.json({error:e.message||'Could not save destination'},{status:500}); }
}
