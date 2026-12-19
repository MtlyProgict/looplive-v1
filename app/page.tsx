'use client';
import { useEffect, useState } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';

type Video = { id: string; title: string; object_key: string; status: string };
type Stream = { id: string; status: string; video_id: string };

export default function Home() {
  const supabase = createSupabaseBrowserClient();
  const [session, setSession] = useState<any>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState<'login'|'signup'>('login');
  const [videos, setVideos] = useState<Video[]>([]);
  const [selected, setSelected] = useState('');
  const [file, setFile] = useState<File|null>(null);
  const [rtmpUrl, setRtmpUrl] = useState('');
  const [streamKey, setStreamKey] = useState('');
  const [resolution, setResolution] = useState('1280x720');
  const [fps, setFps] = useState('30');
  const [bitrate, setBitrate] = useState('2500k');
  const [stream, setStream] = useState<Stream|null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({data}) => setSession(data.session));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);

  async function loadVideos() {
    const {data} = await supabase.from('videos').select('id,title,object_key,status').eq('status','ready').order('created_at',{ascending:false});
    setVideos((data || []) as Video[]);
    if (data?.length && !selected) setSelected(data[0].id);
    const {data:active} = await supabase.from('streams').select('id,status,video_id').in('status',['starting','live','stopping']).maybeSingle();
    setStream(active as Stream|null);
  }
  useEffect(() => { if(session) loadVideos(); }, [session]);
  useEffect(() => {
    if (!session) return;
    const timer = window.setInterval(async () => {
      const response = await fetch('/api/streams/status', { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      setStream(data.stream as Stream | null);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [session]);

  async function authenticate() {
    setBusy(true); setMessage('');
    const result = authMode === 'signup'
      ? await supabase.auth.signUp({email,password})
      : await supabase.auth.signInWithPassword({email,password});
    setBusy(false);
    if(result.error) setMessage(result.error.message);
    else if(authMode === 'signup' && !result.data.session) setMessage('Check your email to confirm your account, then log in.');
  }

  async function uploadVideo() {
    if(!file) return;
    setBusy(true); setMessage('Preparing upload…');
    try {
      const sign = await fetch('/api/uploads/sign',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({filename:file.name,contentType:file.type,size:file.size})});
      const signed = await sign.json(); if(!sign.ok) throw new Error(signed.error || 'Could not prepare upload');
      const put = await fetch(signed.uploadUrl,{method:'PUT',headers:{'content-type':file.type},body:file});
      if(!put.ok) throw new Error('R2 upload failed');
      const done = await fetch('/api/uploads/complete',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({videoId:signed.videoId})});
      const completed = await done.json(); if(!done.ok) throw new Error(completed.error || 'Could not finish upload');
      setFile(null); setMessage('Video uploaded.'); await loadVideos();
    } catch(e:any) { setMessage(e.message); }
    finally { setBusy(false); }
  }

  async function saveDestination() {
    setBusy(true); setMessage('Saving destination…');
    try {
      const r = await fetch('/api/destinations',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({rtmpUrl,streamKey})});
      const d = await r.json(); if(!r.ok) throw new Error(d.error || 'Could not save destination');
      setStreamKey(''); setMessage('RTMP destination saved securely.');
    } catch(e:any) { setMessage(e.message); }
    finally { setBusy(false); }
  }

  async function startStream() {
    setBusy(true); setMessage('Starting stream…');
    try {
      const r = await fetch('/api/streams/start',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({videoId:selected,resolution,fps:Number(fps),bitrate})});
      const d = await r.json(); if(!r.ok) throw new Error(d.error || 'Could not start stream');
      setStream(d.stream); setMessage('Stream process started. Confirm LIVE status in the destination platform.');
    } catch(e:any) { setMessage(e.message); }
    finally { setBusy(false); }
  }

  async function stopStream() {
    setBusy(true); setMessage('Stopping stream…');
    try {
      const r = await fetch('/api/streams/stop',{method:'POST'}); const d = await r.json();
      if(!r.ok) throw new Error(d.error || 'Could not stop stream');
      setStream(null); setMessage('Stream stopped.');
    } catch(e:any) { setMessage(e.message); }
    finally { setBusy(false); await loadVideos(); }
  }

  if(!session) return <main className="shell"><div className="panel" style={{maxWidth:440,margin:'12vh auto'}}><h1>LoopLive Studio</h1><p className="muted">Prerecorded video streaming, made simple.</p><div className="field"><label>Email</label><input value={email} onChange={e=>setEmail(e.target.value)} type="email" autoComplete="email"/></div><div className="field"><label>Password</label><input value={password} onChange={e=>setPassword(e.target.value)} type="password" autoComplete={authMode==='login'?'current-password':'new-password'}/></div><button disabled={busy||!email||!password} onClick={authenticate}>{busy?'Please wait…':authMode==='login'?'Log in':'Create account'}</button><p><button style={{background:'transparent',padding:'8px 0'}} onClick={()=>setAuthMode(authMode==='login'?'signup':'login')}>{authMode==='login'?'Need an account? Sign up':'Already registered? Log in'}</button></p>{message&&<p className="error">{message}</p>}</div></main>;

  return <main className="shell"><header className="row" style={{justifyContent:'space-between'}}><div><h1>LoopLive Studio</h1><p className="muted">Signed in as {session.user.email}</p></div><button className="danger" onClick={()=>supabase.auth.signOut()}>Log out</button></header>
    <div className="grid">
      <section className="panel"><h2>1. Upload video</h2><div className="field"><input type="file" accept="video/mp4,video/quicktime,video/webm" onChange={e=>setFile(e.target.files?.[0]||null)}/></div><button disabled={!file||busy} onClick={uploadVideo}>Upload to R2</button><p className="muted"><small>V1: MP4 recommended. Upload limit is enforced by the server.</small></p><h2 style={{marginTop:24}}>My videos</h2>{videos.length===0?<p className="muted">No videos uploaded yet.</p>:<><select value={selected} onChange={e=>setSelected(e.target.value)}>{videos.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}</select></>}</section>
      <section className="panel"><h2>2. RTMP destination</h2><div className="field"><label>RTMP / RTMPS URL</label><input placeholder="rtmps://…" value={rtmpUrl} onChange={e=>setRtmpUrl(e.target.value)}/></div><div className="field"><label>Stream key</label><input type="password" placeholder="Paste stream key" value={streamKey} onChange={e=>setStreamKey(e.target.value)}/></div><button disabled={busy||!rtmpUrl||!streamKey} onClick={saveDestination}>Save destination</button><p className="muted"><small>Stream keys are encrypted server-side and never sent back to the browser.</small></p></section>
      <section className="panel"><h2>3. Stream settings</h2><div className="field"><label>Resolution</label><select value={resolution} onChange={e=>setResolution(e.target.value)}><option>1920x1080</option><option>1280x720</option><option>854x480</option></select></div><div className="field"><label>Frame rate</label><select value={fps} onChange={e=>setFps(e.target.value)}><option value="30">30 FPS</option><option value="25">25 FPS</option><option value="60">60 FPS</option></select></div><div className="field"><label>Video bitrate</label><select value={bitrate} onChange={e=>setBitrate(e.target.value)}><option>1500k</option><option>2500k</option><option>4000k</option><option>6000k</option></select></div></section>
      <section className="panel"><h2>4. Live control</h2><p>Stream status: <strong className={stream?'success':''}>{stream?.status?.toUpperCase()||'OFFLINE'}</strong></p>{stream?<button className="danger" disabled={busy} onClick={stopStream}>Stop live</button>:<button disabled={busy||!selected||!rtmpUrl} onClick={startStream}>Start live</button>}<p className="muted"><small>One active stream per account. The video loops until you stop it.</small></p><button style={{background:'#34415d'}} onClick={loadVideos}>Refresh status</button></section>
    </div>{message&&<p className={message.toLowerCase().includes('fail')||message.toLowerCase().includes('error')?'error':'success'}>{message}</p>}
  </main>;
}
