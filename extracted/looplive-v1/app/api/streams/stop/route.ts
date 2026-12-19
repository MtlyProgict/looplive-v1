import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { workerRequest } from '@/lib/worker';
import { createSupabaseAdminClient } from '@/lib/supabase-admin';
export async function POST() {
  const supabase = await createSupabaseServerClient();
  const {data:{user}} = await supabase.auth.getUser();
  if(!user) return NextResponse.json({error:'Unauthorized'},{status:401});
  try {
    const {data:stream,error} = await supabase.from('streams').select('id').eq('user_id',user.id).in('status',['starting','live','stopping']).maybeSingle();
    if(error) throw error;
    if(!stream) return NextResponse.json({ok:true,message:'No active stream'});
    const admin = createSupabaseAdminClient();
    await admin.from('streams').update({status:'stopping'}).eq('id',stream.id).eq('user_id',user.id);
    await workerRequest('/stop',{stream_id:stream.id});
    await admin.from('streams').update({status:'stopped',stopped_at:new Date().toISOString()}).eq('id',stream.id).eq('user_id',user.id);
    return NextResponse.json({ok:true});
  } catch(e:any) { return NextResponse.json({error:e.message||'Could not stop stream'},{status:500}); }
}
