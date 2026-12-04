// Hidden voice listener: opens the microphone, runs Vosk on it, and reports the words it hears.
// Nothing is recorded. Audio goes straight from the mic into the recognizer and is dropped.
(async () => {
  try {
    listener.state('loading');
    const grammar = await listener.grammar();
    const model = await window.Vosk.createModel('ldvoice://model/model.tar.gz');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
    const ctx = new AudioContext();
    const recognizer = new model.KaldiRecognizer(ctx.sampleRate, grammar && grammar !== '[]' ? grammar : undefined);
    // Ask for each word's confidence and timing, so the dashboard can tell a clearly spoken "Dashboard" from
    // music or TV that the recognizer squeezed into the closest phrase it knows.
    recognizer.setWords(true);
    recognizer.on('result', (m) => {
      const t = m.result?.text;
      if (!t) return;
      const words = (m.result.result || []).map((w) => ({ word: w.word, conf: w.conf, start: w.start, end: w.end }));
      listener.heard(t, true, words);
    });
    const source = ctx.createMediaStreamSource(stream);
    const node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => { try { recognizer.acceptWaveform(e.inputBuffer); } catch { /* closing */ } };
    source.connect(node);
    node.connect(ctx.destination);
    listener.state('listening');
  } catch (e) {
    const name = `${e.name || ''} ${e.message || e}`;
    const msg = /Permission|NotAllowed/i.test(name) ? (navigator.userAgent.includes('Mac') ? 'The microphone is blocked. Allow Lawless Dashboard in System Settings › Privacy & Security › Microphone.'
      : navigator.userAgent.includes('Windows') ? 'The microphone is blocked. Allow it in Windows Settings › Privacy › Microphone.'
      : 'The microphone is blocked or in use. Check your sound settings.')
      : /NotFound/i.test(name) ? 'No microphone found.' : `Voice control couldn't start (${String(e.message || e).slice(0, 120)})`;
    listener.state('error', msg);
  }
})();
