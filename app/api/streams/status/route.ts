import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { workerRequest } from '@/lib/worker';
import { createSupabaseAdminClient } from '@/lib/supabase-admin';
export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {data:{user}} = await supabase.auth.getUser();
  if(!user) return NextResponse.json({error:'Unauthorized'},{status:401});
  const {data:stream,error} = await supabase.from('streams').select('id,status,video_id,started_at').eq('user_id',user.id).in('status',['starting','live','stopping']).maybeSingle();
  if(error) return NextResponse.json({error:error.message},{status:500});
  if(!stream) return NextResponse.json({stream:null});
  try {
    const worker = await workerRequest(`/status/${stream.id}`,undefined,'GET');
    const admin = createSupabaseAdminClient();
    if(worker.status==='live' && stream.status!=='live') await admin.from('streams').update({status:'live',started_at:new Date().toISOString()}).eq('id',stream.id).eq('user_id',user.id);
    if(worker.status==='exited'||worker.status==='failed'||worker.status==='not_found') await admin.from('streams').update({status:'error',error_message:worker.error||'Streaming process exited'}).eq('id',stream.id).eq('user_id',user.id);
    return NextResponse.json({stream:{...stream,status:worker.status}});
  } catch { return NextResponse.json({stream}); }
}
