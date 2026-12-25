// Fallback co-op transport through free public MQTT brokers (over secure WebSockets). Used when a direct
// WebRTC link can't be made, e.g. phone and computer on a router without hairpinning or mDNS. Works on any
// network that can open a website, at the cost of slightly higher latency.
const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
const TOPIC = 'lishans-sots/v1/';
const SILENCE_TIMEOUT = 10000;
const enc = new TextEncoder();
const dec = new TextDecoder();

const mqttString = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(type, body) {
  const len = [];
  let n = body.length;
  do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; len.push(d); } while (n > 0);
  const out = new Uint8Array(1 + len.length + body.length);
  out[0] = type; out.set(len, 1); out.set(body, 1 + len.length);
  return out;
}

// Minimal MQTT 3.1.1 client: QoS 0 publish/subscribe only.
class MqttClient {
  constructor(url, onOpen, onMessage, onClose) {
    this.id = 'sots-' + Math.random().toString(36).slice(2, 10);
    this.subs = [];
    this.open = false;
    this.buf = new Uint8Array(0);
    this.onMessage = onMessage;
    this.onClose = onClose;
    const ws = this.ws = new WebSocket(url, 'mqtt');
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(packet(0x10, [...mqttString('MQTT'), 4, 2, 0, 60, ...mqttString(this.id)]));
    ws.onmessage = (e) => this.receive(new Uint8Array(e.data), onOpen);
    ws.onclose = ws.onerror = () => this.shutdown();
    this.ping = setInterval(() => { if (this.open) ws.send(packet(0xc0, [])); }, 30000);
  }

  receive(chunk, onOpen) {
    const b = new Uint8Array(this.buf.length + chunk.length);
    b.set(this.buf); b.set(chunk, this.buf.length);
    let i = 0;
    while (i + 2 <= b.length) {
      let len = 0, mult = 1, j = i + 1, byte;
      do { if (j >= b.length) { this.buf = b.slice(i); return; } byte = b[j++]; len += (byte & 127) * mult; mult *= 128; } while (byte & 128);
      if (j + len > b.length) break;
      const type = b[i] & 0xf0, body = b.subarray(j, j + len);
      if (type === 0x20) { this.open = this.everOpen = true; onOpen(this); }
      else if (type === 0x30) {
        const tl = (body[0] << 8) | body[1];
        const topic = dec.decode(body.subarray(2, 2 + tl));
        const start = 2 + tl + ((b[i] & 0x06) ? 2 : 0);
        try { this.onMessage(topic, JSON.parse(dec.decode(body.subarray(start)))); } catch { /* ignore foreign payloads */ }
      }
      i = j + len;
    }
    this.buf = b.slice(i);
  }

  subscribe(topic) {
    const id = (this.subs.push(topic) % 65535) + 1;
    this.ws.send(packet(0x82, [id >> 8, id & 255, ...mqttString(topic), 0]));
  }

  publish(topic, obj) {
    if (this.open) this.ws.send(packet(0x30, [...mqttString(topic), ...enc.encode(JSON.stringify(obj))]));
  }

  shutdown() {
    if (this.closed) return;
    this.closed = true;
    this.open = false;
    clearInterval(this.ping);
    try { this.ws.close(); } catch {}
    this.onClose?.();
  }
}

// Looks like a PeerJS DataConnection to Net: on(open|data|close|error), open, send(), close().
export class RelayConn {
  constructor(client, outTopic, tag) {
    this.client = client;
    this.outTopic = outTopic;
    this.tag = tag;
    this.open = false;
    this.handlers = {};
    this.lastHeard = performance.now();
    this.watch = setInterval(() => { if (this.open && performance.now() - this.lastHeard > SILENCE_TIMEOUT) this.close(); }, 1000);
  }
  on(evt, fn) { (this.handlers[evt] ||= []).push(fn); }
  emit(evt, arg) { for (const fn of this.handlers[evt] || []) fn(arg); }
  markOpen() { if (this.open || this.closed) return; this.open = true; this.emit('open'); }
  send(m) { if (this.open) this.client.publish(this.outTopic, { ...this.tag, k: 'msg', m }); }
  heard(m) { this.lastHeard = performance.now(); if (m !== undefined) this.emit('data', m); }
  close(notify = true) {
    if (this.closed) return;
    if (notify) this.client.publish(this.outTopic, { ...this.tag, k: 'bye' });
    this.closed = true;
    this.open = false;
    clearInterval(this.watch);
    this.emit('close');
  }
}

export class RelayHost {
  // onGuest(conn) is called with a new RelayConn for each guest that knocks; onReady once a broker is listening.
  constructor(code, onGuest, onReady) {
    this.code = code;
    this.onGuest = onGuest;
    this.clients = [];
    this.guests = new Map();
    const inbox = TOPIC + code + '/host';
    for (const url of BROKERS) {
      const c = new MqttClient(url, (cl) => { cl.subscribe(inbox); onReady?.(); }, (topic, env) => this.handle(c, env), () => {
        for (const g of this.guests.values()) if (g.client === c) g.close(false);
      });
      this.clients.push(c);
    }
  }

  handle(client, env) {
    if (!env || typeof env.g !== 'string') return;
    const out = TOPIC + this.code + '/' + env.g;
    let conn = this.guests.get(env.g);
    if (env.k === 'join') {
      if (!conn || conn.closed) {
        conn = new RelayConn(client, out, {});
        conn.on('close', () => { if (this.guests.get(env.g) === conn) this.guests.delete(env.g); });
        this.guests.set(env.g, conn);
        this.onGuest(conn);
      }
      client.publish(out, { k: 'accept' });
      setTimeout(() => conn.markOpen(), 0);
    } else if (conn && conn.client === client) {
      if (env.k === 'msg') conn.heard(env.m);
      else if (env.k === 'bye') conn.close(false);
    }
  }

  destroy() {
    for (const g of this.guests.values()) g.close();
    for (const c of this.clients) c.shutdown();
  }
}

export class RelayGuest {
  // onConn(conn) receives the RelayConn as soon as a broker connects; it emits 'open' once the host accepts.
  // onFail('no-host' | 'no-broker') if nobody answers.
  constructor(code, onConn, onFail) {
    this.gid = Math.random().toString(36).slice(2, 10);
    this.code = code;
    this.clients = [];
    this.conn = null;
    const inbox = TOPIC + code + '/' + this.gid;
    const hostTopic = TOPIC + code + '/host';
    let failures = 0;
    for (const url of BROKERS) {
      const c = new MqttClient(url, (cl) => {
        if (this.conn) return;
        cl.subscribe(inbox);
        this.conn = new RelayConn(cl, hostTopic, { g: this.gid });
        onConn(this.conn);
        const knock = () => cl.publish(hostTopic, { g: this.gid, k: 'join' });
        knock();
        this.knocker = setInterval(knock, 1500);
        this.giveUp = setTimeout(() => { if (!this.conn.open) { this.stopKnocking(); onFail('no-host'); } }, 12000);
      }, (topic, env) => {
        if (!this.conn || this.conn.client !== c || topic !== inbox) return;
        if (env.k === 'accept') { this.stopKnocking(); this.conn.markOpen(); this.conn.heard(); }
        else if (env.k === 'msg') this.conn.heard(env.m);
        else if (env.k === 'bye') this.conn.close(false);
      }, () => {
        if (this.conn?.client === c) this.conn.close(false);
        else if (!c.everOpen && ++failures === BROKERS.length && !this.conn) onFail('no-broker');
      });
      this.clients.push(c);
    }
  }

  stopKnocking() { clearInterval(this.knocker); clearTimeout(this.giveUp); }

  destroy() {
    this.stopKnocking();
    this.conn?.close();
    for (const c of this.clients) c.shutdown();
  }
}
