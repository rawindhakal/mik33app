import 'dart:async';
import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import '../core/theme.dart';
import '../core/app_state.dart';
import '../widgets/mig_widgets.dart';
import '../widgets/shared_post.dart';

/// Live video. Cameras connect device-to-device (WebRTC); the server only introduces people and
/// passes chat, likes and gifts along. Nothing is recorded.

const _pink = Color(0xFFFF2E63);
const _screen = MethodChannel('mivoo/screen');

Future<MediaStream> _camera() => navigator.mediaDevices.getUserMedia({
      'audio': {'echoCancellation': true, 'noiseSuppression': true},
      // The sensor's own 4:3 shape, long side first; anything narrower is cropped and looks zoomed.
      'video': {'facingMode': 'user', 'width': {'ideal': 1280}, 'height': {'ideal': 960}, 'frameRate': {'ideal': 24}},
    });

Map<String, dynamic> _map(dynamic v) => v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};

/// "Go live": ask for a title, open the camera and start.
Future<void> startLive(BuildContext context, AppState app) async {
  final title = TextEditingController();
  final go = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) => Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.viewInsetsOf(ctx).bottom),
      child: SafeArea(
        top: false,
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('Go live', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
          const SizedBox(height: 10),
          TextField(controller: title, maxLength: 60, decoration: const InputDecoration(hintText: 'What is your live about? (optional)', counterText: '')),
          const SizedBox(height: 8),
          const Text('Up to 2 guests can join you. Nothing is recorded or saved.', style: TextStyle(fontSize: 12.5)),
          const SizedBox(height: 12),
          FilledButton(style: FilledButton.styleFrom(backgroundColor: _pink, foregroundColor: Colors.white), onPressed: () => Navigator.pop(ctx, true), child: const Text('Start live')),
        ]),
      ),
    ),
  );
  if (go != true || !context.mounted) return;
  MediaStream stream;
  try {
    stream = await _camera();
  } catch (_) {
    app.showToast('Allow the camera and microphone to go live', isError: true);
    return;
  }
  final r = await app.liveEmit('live:start', {'title': title.text});
  if (r['error'] != null || !context.mounted) {
    await _stop(stream);
    app.showToast('${r['error'] ?? 'Could not start'}', isError: true);
    return;
  }
  await _open(context, app, r, stream);
}

/// Watch a live (or take your own seat again).
Future<void> watchLive(BuildContext context, AppState app, Map<String, dynamic> live) async {
  MediaStream? stream;
  if (_map(live['host'])['userId'] == app.me?.id) {
    try {
      stream = await _camera();
    } catch (_) {
      app.showToast('Allow the camera and microphone to go live', isError: true);
      return;
    }
  }
  if (!context.mounted) return;
  await _open(context, app, {'live': live}, stream, join: true);
}

Future<void> _stop(MediaStream? s) async {
  if (s == null) return;
  for (final t in s.getTracks()) {
    await t.stop();
  }
  await s.dispose();
}

Future<void> _open(BuildContext context, AppState app, Map<String, dynamic> r, MediaStream? stream, {bool join = false}) =>
    Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(builder: (_) => LiveScreen(app: app, start: r, stream: stream, join: join)));

class _Peer {
  final RTCPeerConnection pc;
  Future<void> queue = Future.value();
  _Peer(this.pc);
}

class LiveScreen extends StatefulWidget {
  final AppState app;
  final Map<String, dynamic> start;
  final MediaStream? stream;
  final bool join;
  const LiveScreen({super.key, required this.app, required this.start, this.stream, this.join = false});

  @override
  State<LiveScreen> createState() => _LiveScreenState();
}

class _LiveScreenState extends State<LiveScreen> {
  AppState get app => widget.app;
  late Map<String, dynamic> _live = _map(widget.start['live']);
  late MediaStream? _stream = widget.stream;
  List<Map<String, dynamic>> _ice = const [];
  late String _role = _map(_live['host'])['userId'] == app.me?.id ? 'host' : 'viewer';
  final _out = <String, _Peer>{}; // my camera to them
  final _in = <String, _Peer>{}; // their camera to me
  final _video = <String, RTCVideoRenderer>{}; // by publisher connection id
  RTCVideoRenderer? _mine;
  final _lines = <Map<String, dynamic>>[];
  final _requests = <int, Map<String, dynamic>>{};
  final _effects = <Widget>[];
  final _chat = TextEditingController();
  final _scroll = ScrollController();
  final _handlers = <String, void Function(dynamic)>{};
  bool _front = true, _micOn = true, _camOn = true, _closing = false;

  String get _myId => app.socket?.id ?? '';
  int get _meId => app.me?.id ?? 0;
  bool get _forMe => mounted && !_closing;
  List<Map<String, dynamic>> get _publishers => ((_live['publishers'] as List?) ?? []).map(_map).toList();

  @override
  void initState() {
    super.initState();
    _screen.invokeMethod('keepOn', true).ignore();
    _listen();
    _begin();
  }

  Future<void> _begin() async {
    await Helper.setSpeakerphoneOn(true);
    if (_stream != null) await _showMine();
    var r = widget.start;
    if (widget.join) {
      r = await app.liveEmit('live:join', {'id': _live['id']});
      if (!mounted) return;
      if (r['error'] != null) {
        app.showToast('${r['error']}', isError: true);
        return _leave(tell: false);
      }
    }
    setState(() {
      _live = _map(r['live']);
      _ice = ((r['iceServers'] as List?) ?? []).map(_map).toList();
    });
    _add({'kind': 'sys', 'text': _role == 'host' ? 'You are live. Nothing is recorded.' : 'Be kind. You can leave any time.'});
  }

  Future<void> _showMine() async {
    final renderer = RTCVideoRenderer();
    await renderer.initialize();
    renderer.srcObject = _stream;
    if (mounted) setState(() => _mine = renderer);
  }

  void _on(String event, void Function(Map<String, dynamic>) fn) {
    void handler(dynamic data) {
      if (!_forMe) return;
      final m = _map(data);
      if (m['liveId'] != null && m['liveId'] != _live['id']) return;
      fn(m);
    }

    _handlers[event] = handler;
    app.socket?.on(event, handler);
  }

  void _listen() {
    _on('live:state', (m) {
      if (m['id'] != _live['id']) return;
      setState(() => _live = m);
      final keep = _publishers.map((p) => p['sid']).toSet();
      for (final sid in _video.keys.toList()) {
        if (!keep.contains(sid)) _drop(_in, sid);
      }
    });
    _on('live:peer-join', (m) {
      if (_stream != null) _publishTo('${m['sid']}');
    });
    _on('live:peer-left', (m) {
      _drop(_out, '${m['sid']}');
      _drop(_in, '${m['sid']}');
    });
    _on('live:signal', _signal);
    _on('live:chat', (m) => _add(m));
    _on('live:like', (m) {
      setState(() => _live['likes'] = m['likes']);
      _float('❤️');
    });
    _on('live:gift', _playGift);
    _on('live:request', (m) {
      final u = _map(m['user']);
      setState(() => _requests[(u['userId'] as num).toInt()] = u);
      _add({'kind': 'guest', 'from': u, 'text': 'wants to join as a guest'});
    });
    _on('live:invited', (_) => _inviteSheet());
    _on('live:declined', (_) => app.showToast('The host said not now'));
    _on('live:promoted', (m) => _startGuest(((m['peers'] as List?) ?? []).map((e) => '$e').toList()));
    _on('live:demoted', (_) async {
      await _stopPublishing();
      if (mounted) setState(() => _role = 'viewer');
      app.showToast('You left the guest seat');
    });
    _on('live:ended', (m) {
      if (m['id'] != _live['id']) return;
      const why = {'removed': 'The host removed you from this live', 'moderator': 'A moderator ended this live', 'moved': 'You opened this live on another device'};
      app.showToast(why[m['reason']] ?? 'The live has ended');
      _leave(tell: false);
    });
    // Back after a lost connection: join again with fresh connections.
    _on('connect', (_) async {
      for (final sid in _in.keys.toList()) {
        _drop(_in, sid);
      }
      for (final sid in _out.keys.toList()) {
        _drop(_out, sid);
      }
      if (_role == 'guest') {
        await _stopPublishing();
        _role = 'viewer';
      }
      final r = await app.liveEmit('live:join', {'id': _live['id']});
      if (!mounted) return;
      if (r['error'] != null) {
        app.showToast('${r['error']}', isError: true);
        return _leave(tell: false);
      }
      setState(() => _live = _map(r['live']));
    });
  }

  // --- WebRTC --------------------------------------------------------------------------------
  Future<_Peer> _peer(Map<String, _Peer> map, String sid, String pub) async {
    final pc = await createPeerConnection({'iceServers': _ice, 'sdpSemantics': 'unified-plan'});
    final peer = _Peer(pc);
    map[sid] = peer;
    pc.onIceCandidate = (c) => app.socket?.emit('live:signal', {'to': sid, 'pub': pub, 'data': {'ice': c.toMap()}});
    return peer;
  }

  void _drop(Map<String, _Peer> map, String sid) {
    map.remove(sid)?.pc.close();
    if (identical(map, _in)) {
      final r = _video.remove(sid);
      if (r != null) {
        r.srcObject = null;
        r.dispose();
        if (mounted) setState(() {});
      }
    }
  }

  Future<void> _publishTo(String sid) async {
    _drop(_out, sid);
    final me = _myId;
    final peer = await _peer(_out, sid, me);
    for (final track in _stream!.getTracks()) {
      final sender = await peer.pc.addTrack(track, _stream!);
      if (track.kind == 'video') {
        // Kept modest: the publisher uploads one copy per person watching.
        final p = sender.parameters;
        if (p.encodings?.isNotEmpty ?? false) {
          p.encodings!.first.maxBitrate = 1000000;
          p.encodings!.first.scaleResolutionDownBy = 4 / 3; // send 960x720
          p.encodings!.first.maxFramerate = 24;
          await sender.setParameters(p);
        }
      }
    }
    final offer = await peer.pc.createOffer({});
    await peer.pc.setLocalDescription(offer);
    app.socket?.emit('live:signal', {'to': sid, 'pub': me, 'data': {'sdp': offer.toMap()}});
  }

  Future<void> _signal(Map<String, dynamic> m) async {
    final from = '${m['from']}', pub = '${m['pub']}';
    final data = _map(m['data']);
    final mine = pub == _myId;
    final sdp = data['sdp'] == null ? null : _map(data['sdp']);
    var peer = (mine ? _out : _in)[from];
    if (!mine && sdp?['type'] == 'offer') {
      _drop(_in, from);
      // Reserve the slot before awaiting, so the candidates that follow queue behind the offer.
      final ready = Completer<void>();
      final made = _peer(_in, from, from);
      peer = await made;
      peer.queue = ready.future;
      peer.pc.onTrack = (e) async {
        if (e.streams.isEmpty) return;
        final r = _video[from] ?? RTCVideoRenderer();
        if (!_video.containsKey(from)) {
          _video[from] = r;
          await r.initialize();
        }
        r.srcObject = e.streams.first;
        if (mounted) setState(() {});
      };
      ready.complete();
    }
    if (peer == null) return;
    final p = peer;
    p.queue = p.queue.then((_) async {
      if (sdp != null) {
        await p.pc.setRemoteDescription(RTCSessionDescription(sdp['sdp'] as String?, sdp['type'] as String?));
        if (sdp['type'] == 'offer') {
          final answer = await p.pc.createAnswer({});
          await p.pc.setLocalDescription(answer);
          app.socket?.emit('live:signal', {'to': from, 'pub': pub, 'data': {'sdp': answer.toMap()}});
        }
      } else if (data['ice'] != null) {
        final ice = _map(data['ice']);
        await p.pc.addCandidate(RTCIceCandidate(ice['candidate'] as String?, ice['sdpMid'] as String?, (ice['sdpMLineIndex'] as num?)?.toInt()));
      }
    }).catchError((Object e) => debugPrint('live signal: $e'));
  }

  Future<void> _stopPublishing() async {
    for (final sid in _out.keys.toList()) {
      _drop(_out, sid);
    }
    final s = _stream, r = _mine;
    _stream = null;
    _mine = null;
    r?.srcObject = null;
    await r?.dispose();
    await _stop(s);
  }

  Future<void> _startGuest(List<String> peers) async {
    try {
      _stream = await _camera();
    } catch (_) {
      app.socket?.emit('live:unguest', {});
      return app.showToast('Allow the camera and microphone to join', isError: true);
    }
    await _showMine();
    setState(() => _role = 'guest');
    for (final sid in peers) {
      await _publishTo(sid);
    }
  }

  // --- Leaving -------------------------------------------------------------------------------
  Future<void> _leave({bool tell = true}) async {
    if (_closing) return;
    _closing = true;
    if (tell) app.socket?.emit(_role == 'host' ? 'live:end' : 'live:leave', {});
    if (mounted) Navigator.of(context).popUntil((r) => r is PageRoute);
    if (mounted) Navigator.of(context).pop();
  }

  Future<void> _report() async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Report this live?'),
        content: const Text('The mivoo team will look at it.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Report')),
        ],
      ),
    );
    if (yes != true) return;
    final r = await app.liveEmit('live:report');
    app.showToast('${r['error'] ?? 'Reported. Thank you.'}', isError: r['error'] != null);
  }

  Future<void> _confirmClose() async {
    if (_role == 'host') {
      final yes = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('End your live?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep going')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('End live')),
          ],
        ),
      );
      if (yes != true) return;
    }
    await _leave();
  }

  @override
  void dispose() {
    for (final e in _handlers.entries) {
      app.socket?.off(e.key, e.value);
    }
    if (!_closing) app.socket?.emit(_role == 'host' ? 'live:end' : 'live:leave', {});
    _closing = true;
    for (final p in [..._in.values, ..._out.values]) {
      p.pc.close();
    }
    for (final r in _video.values) {
      r.srcObject = null;
      r.dispose();
    }
    _mine?.srcObject = null;
    _mine?.dispose();
    _stop(_stream);
    _screen.invokeMethod('keepOn', false).ignore();
    _chat.dispose();
    _scroll.dispose();
    app.refreshLives();
    super.dispose();
  }

  // --- Chat, people, gifts -------------------------------------------------------------------
  void _add(Map<String, dynamic> line) {
    if (!mounted) return;
    setState(() {
      _lines.add(line);
      if (_lines.length > 40) _lines.removeAt(0);
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent);
    });
  }

  Future<void> _say() async {
    final text = _chat.text.trim();
    if (text.isEmpty) return;
    _chat.clear();
    final r = await app.liveEmit('live:chat', {'text': text});
    if (r['error'] != null) app.showToast('${r['error']}', isError: true);
  }

  Future<void> _answer(int userId, bool accept) async {
    setState(() => _requests.remove(userId));
    final r = await app.liveEmit('live:answer', {'userId': userId, 'accept': accept});
    if (r['error'] != null) app.showToast('${r['error']}', isError: true);
  }

  Future<void> _inviteSheet() async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Join the live?'),
        content: const Text('The host invited you. Your camera and microphone will be on for everyone watching.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('No thanks')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Join with camera')),
        ],
      ),
    );
    if (yes != true) return;
    final r = await app.liveEmit('live:accept');
    if (r['error'] != null) app.showToast('${r['error']}', isError: true);
  }

  Future<void> _viewersSheet() async {
    final r = await app.liveEmit('live:viewers');
    if (!mounted) return;
    final viewers = ((r['viewers'] as List?) ?? []).map(_map).toList();
    final host = _role == 'host';
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(16, 0, 16, 12), children: [
          Text('Watching · ${viewers.length}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
          if (viewers.isEmpty) const Padding(padding: EdgeInsets.all(12), child: Text('No one yet.')),
          for (final v in viewers)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: MigAvatar(avatar: _map(v['avatar']), name: '${v['username']}', size: 36),
              title: Text('@${v['username']}', style: TextStyle(fontWeight: FontWeight.w800, color: MigColors.usernameColor(username: '${v['username']}'))),
              trailing: !host
                  ? null
                  : Row(mainAxisSize: MainAxisSize.min, children: [
                      if (v['guest'] == true)
                        TextButton(onPressed: () { app.socket?.emit('live:unguest', {'userId': v['userId']}); Navigator.pop(ctx); }, child: const Text('Unseat'))
                      else
                        TextButton(
                          onPressed: () async {
                            Navigator.pop(ctx);
                            final a = await app.liveEmit('live:invite', {'userId': v['userId']});
                            app.showToast('${a['error'] ?? 'Invite sent'}', isError: a['error'] != null);
                          },
                          child: const Text('Invite'),
                        ),
                      TextButton(onPressed: () { app.socket?.emit('live:kick', {'userId': v['userId']}); Navigator.pop(ctx); }, child: const Text('Remove')),
                    ]),
            ),
        ]),
      ),
    );
  }

  Future<void> _giftSheet() async {
    final people = _publishers.where((p) => p['userId'] != _meId).toList();
    if (people.isEmpty) return;
    List<Map<String, dynamic>> gifts;
    try {
      final cat = await app.api.get('/store/catalog');
      gifts = ((cat['gifts'] as List?) ?? []).map(_map).toList();
    } catch (e) {
      return app.showToast('$e', isError: true);
    }
    if (!mounted) return;
    var to = people.first['userId'];
    var credit = app.me?.mikCredit ?? 0;
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => SafeArea(
          child: SizedBox(
            height: MediaQuery.sizeOf(ctx).height * .48,
            child: Column(children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(children: [
                  const Expanded(child: Text('Send a gift', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900))),
                  Text('$credit mivooCredit', style: const TextStyle(fontSize: 12)),
                ]),
              ),
              Wrap(spacing: 6, children: [
                for (final p in people) ChoiceChip(label: Text('@${p['username']}'), selected: to == p['userId'], onSelected: (_) => setS(() => to = p['userId'])),
              ]),
              Expanded(
                child: GridView.builder(
                  padding: const EdgeInsets.all(12),
                  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 100, mainAxisSpacing: 8, crossAxisSpacing: 8),
                  itemCount: gifts.length,
                  itemBuilder: (_, i) {
                    final g = gifts[i];
                    return InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: () async {
                        final r = await app.liveEmit('live:gift', {'code': g['code'], 'to': to});
                        if (r['error'] != null) return app.showToast('${r['error']}', isError: true);
                        app.refreshMe();
                        if (ctx.mounted) setS(() => credit = (r['mikCredit'] as num).toInt());
                      },
                      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                        GiftIconWidget(icon: '${g['icon']}', size: 30, baseUrl: app.api.baseUrl),
                        Text('${g['name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                        Text('${g['price']}', style: const TextStyle(fontSize: 11)),
                      ]),
                    );
                  },
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }

  // --- Effects -------------------------------------------------------------------------------
  void _effect(Widget Function(Key key) build, Duration life) {
    if (!mounted || _effects.length > 60) return;
    final key = UniqueKey();
    setState(() => _effects.add(build(key)));
    Future.delayed(life, () {
      if (mounted) setState(() => _effects.removeWhere((w) => w.key == key));
    });
  }

  void _float(String icon, {double size = 26}) {
    final rnd = Random();
    final right = 14 + rnd.nextDouble() * 80;
    _effect((k) => _Flight(key: k, icon: icon, baseUrl: app.api.baseUrl, size: size, from: Offset(-right, -110), to: Offset(-right, -520), fromBottomRight: true), const Duration(milliseconds: 2100));
  }

  void _playGift(Map<String, dynamic> g) {
    final icon = '${g['icon']}';
    final rnd = Random();
    final size = MediaQuery.sizeOf(context);
    void scatter(String effect, int count) {
      for (var i = 0; i < count; i++) {
        final x = rnd.nextDouble() * (size.width - 40);
        final from = effect == 'burst' ? Offset(size.width / 2 - 20, size.height * .42) : Offset(x, -60 - rnd.nextDouble() * 320);
        final to = effect == 'burst' ? from + Offset(rnd.nextDouble() * 320 - 160, rnd.nextDouble() * 320 - 160) : Offset(x, size.height + 40);
        _effect((k) => _Flight(key: k, icon: icon, baseUrl: app.api.baseUrl, size: 32, from: from, to: to), Duration(milliseconds: effect == 'burst' ? 1600 : 2600));
      }
    }

    switch (g['effect']) {
      case 'burst':
        scatter('burst', 14);
      case 'rain':
        scatter('rain', 26);
      case 'royal':
        scatter('rain', 28);
        _effect(
          (k) => Align(
            key: k,
            alignment: const Alignment(0, -.2),
            child: TweenAnimationBuilder<double>(
              tween: Tween(begin: .2, end: 1),
              duration: const Duration(milliseconds: 700),
              curve: Curves.elasticOut,
              builder: (_, v, child) => Transform.scale(scale: v, child: child),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                GiftIconWidget(icon: icon, size: 150, baseUrl: app.api.baseUrl),
                Text('${g['name']}', style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.w900, shadows: [Shadow(color: Color(0xFFFFC83D), blurRadius: 24)])),
              ]),
            ),
          ),
          const Duration(milliseconds: 3400),
        );
      default:
        _float(icon, size: 34);
    }
    final from = _map(g['from']), to = _map(g['to']);
    final involved = from['userId'] == _meId || to['userId'] == _meId;
    _add({'kind': 'gift', 'from': from, 'text': 'sent ${g['name']} to ${to['username']}', if (involved) 'share': {'id': g['giftId'], 'name': g['name'], 'icon': icon, 'from': from['username'], 'to': to['username']}});
  }

  // --- View ----------------------------------------------------------------------------------
  Widget _tile(Map<String, dynamic> p, {required bool big}) {
    final me = p['userId'] == _meId && _mine != null;
    final renderer = me ? _mine : _video['${p['sid']}'];
    final view = renderer?.srcObject != null
        ? RTCVideoView(renderer!, mirror: me && _front, objectFit: big ? RTCVideoViewObjectFit.RTCVideoViewObjectFitContain : RTCVideoViewObjectFit.RTCVideoViewObjectFitCover)
        : ColoredBox(
            color: const Color(0xFF111522),
            child: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
              MigAvatar(avatar: _map(p['avatar']), name: '${p['username']}', size: big ? 72 : 40),
              const SizedBox(height: 8),
              const Text('Connecting…', style: TextStyle(color: Color(0xFFAEB6CC), fontSize: 12)),
            ])),
          );
    if (big) return view;
    return GestureDetector(
      onTap: _role == 'host' ? () => _viewersSheet() : null,
      child: Container(
        width: 110,
        height: 150,
        margin: const EdgeInsets.only(bottom: 10),
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(16)),
        foregroundDecoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: Colors.white70, width: 2)),
        child: Stack(fit: StackFit.expand, children: [
          view,
          Positioned(left: 8, bottom: 5, child: Text('${p['username']}', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800, shadows: [Shadow(blurRadius: 4)]))),
        ]),
      ),
    );
  }

  Widget _pill(String text, {VoidCallback? onTap, Color color = Colors.black54}) => GestureDetector(
        onTap: onTap,
        child: Container(
          margin: const EdgeInsets.only(left: 6),
          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
          decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(99)),
          child: Text(text, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
        ),
      );

  Widget _button(IconData icon, String label, VoidCallback onTap, {bool off = false}) => Padding(
        padding: const EdgeInsets.only(left: 6),
        child: IconButton.filled(
          tooltip: label,
          onPressed: onTap,
          style: IconButton.styleFrom(backgroundColor: off ? _pink : Colors.black45, foregroundColor: Colors.white, fixedSize: const Size(40, 40), padding: EdgeInsets.zero),
          icon: Icon(icon, size: 20),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final host = _map(_live['host']);
    final pubs = _publishers;
    final main = pubs.where((p) => p['role'] == 'host').firstOrNull;
    final guests = pubs.where((p) => p['role'] == 'guest').toList();
    final publishing = _role != 'viewer';
    final title = '${_live['title'] ?? ''}';
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _confirmClose();
      },
      child: Scaffold(
        backgroundColor: const Color(0xFF05060A),
        resizeToAvoidBottomInset: false,
        body: Stack(children: [
          if (main != null) Positioned.fill(child: _tile(main, big: true)),
          // Shade behind the top bar and the chat, so white text reads over a bright video.
          const Positioned.fill(
            child: IgnorePointer(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Color(0x99000000), Color(0x00000000), Color(0x00000000), Color(0xB3000000)],
                    stops: [0, .18, .55, 1],
                  ),
                ),
              ),
            ),
          ),
          Positioned(right: 10, top: MediaQuery.paddingOf(context).top + 60, child: Column(children: [for (final g in guests) _tile(g, big: false)])),
          Positioned.fill(child: IgnorePointer(child: Stack(children: _effects))),
          Positioned(
            left: 12,
            right: 8,
            top: MediaQuery.paddingOf(context).top + 8,
            child: Row(children: [
              MigAvatar(avatar: _map(host['avatar']), name: '${host['username'] ?? ''}', size: 36),
              const SizedBox(width: 8),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${host['username'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: MigColors.usernameColor(username: '${host['username']}'), fontWeight: FontWeight.w800)),
                  Text(title.isNotEmpty ? title : '❤️ ${_live['likes'] ?? 0}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white70, fontSize: 11)),
                ]),
              ),
              _pill('LIVE', color: _pink),
              _pill('👁 ${_live['viewers'] ?? 0}', onTap: _viewersSheet),
              _pill('🎁 ${_live['coins'] ?? 0}'),
              if (_role != 'host') IconButton(tooltip: 'Report this live', onPressed: _report, visualDensity: VisualDensity.compact, icon: const Icon(Icons.flag_outlined, color: Colors.white)),
              IconButton(tooltip: 'Close live', onPressed: _confirmClose, icon: const Icon(Icons.close_rounded, color: Colors.white)),
            ]),
          ),
          Positioned(
            left: 10,
            right: 10,
            bottom: 10 + max(MediaQuery.viewInsetsOf(context).bottom, MediaQuery.paddingOf(context).bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              if (_role == 'host')
                for (final e in _requests.entries)
                  Container(
                    margin: const EdgeInsets.only(bottom: 6),
                    padding: const EdgeInsets.only(left: 12),
                    decoration: BoxDecoration(color: Colors.black87, borderRadius: BorderRadius.circular(14)),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Text('@${e.value['username']} wants to join', style: const TextStyle(color: Colors.white, fontSize: 13)),
                      TextButton(onPressed: () => _answer(e.key, true), child: const Text('Accept')),
                      IconButton(onPressed: () => _answer(e.key, false), icon: const Icon(Icons.close_rounded, color: Colors.white, size: 18)),
                    ]),
                  ),
              ConstrainedBox(
                constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .26, maxWidth: MediaQuery.sizeOf(context).width * .82),
                child: ListView.builder(
                  controller: _scroll,
                  shrinkWrap: true,
                  padding: EdgeInsets.zero,
                  itemCount: _lines.length,
                  itemBuilder: (_, i) {
                    final l = _lines[i];
                    final from = l['from'] is Map ? _map(l['from']) : null;
                    final color = switch (l['kind']) { 'gift' => const Color(0xFFFFD76A), 'guest' => const Color(0xFF9FF0B4), 'chat' => Colors.white, _ => const Color(0xFFB9C0D4) };
                    return GestureDetector(
                      onTap: l['share'] == null ? null : () => showShareGiftSheet(context, app, _map(l['share'])),
                      child: Padding(
                        padding: const EdgeInsets.only(bottom: 5),
                        child: Text.rich(
                          TextSpan(children: [
                            if (from != null) TextSpan(text: '${from['username']} ', style: const TextStyle(color: Color(0xFF8FD3FF), fontWeight: FontWeight.w800)),
                            TextSpan(text: '${l['text']}', style: TextStyle(color: color)),
                            if (l['share'] != null) const TextSpan(text: '  Share ↗', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900)),
                          ]),
                          style: const TextStyle(fontSize: 13.5, height: 1.4, shadows: [Shadow(blurRadius: 3)]),
                        ),
                      ),
                    );
                  },
                ),
              ),
              const SizedBox(height: 4),
              // Camera controls get their own row, so the message box keeps its width.
              if (publishing)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                  _button(_micOn ? Icons.mic_rounded : Icons.mic_off_rounded, 'Microphone', () {
                    setState(() => _micOn = !_micOn);
                    for (final t in _stream?.getAudioTracks() ?? []) {
                      t.enabled = _micOn;
                    }
                  }, off: !_micOn),
                  _button(_camOn ? Icons.videocam_rounded : Icons.videocam_off_rounded, 'Camera', () {
                    setState(() => _camOn = !_camOn);
                    for (final t in _stream?.getVideoTracks() ?? []) {
                      t.enabled = _camOn;
                    }
                  }, off: !_camOn),
                  _button(Icons.cameraswitch_rounded, 'Flip camera', () async {
                    final track = _stream?.getVideoTracks().firstOrNull;
                    if (track == null) return;
                    await Helper.switchCamera(track);
                    setState(() => _front = !_front);
                  }),
                  if (_role == 'guest') _button(Icons.logout_rounded, 'Leave the guest seat', () => app.socket?.emit('live:unguest', {})),
                  ]),
                ),
              Row(children: [
                Expanded(
                  child: TextField(
                    controller: _chat,
                    maxLength: 200,
                    onSubmitted: (_) => _say(),
                    textInputAction: TextInputAction.send,
                    style: const TextStyle(color: Colors.white),
                    decoration: InputDecoration(
                      hintText: 'Say something…',
                      hintStyle: const TextStyle(color: Colors.white70),
                      counterText: '',
                      isDense: true,
                      filled: true,
                      fillColor: Colors.black45,
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(99), borderSide: BorderSide.none),
                    ),
                  ),
                ),
                if (_role == 'viewer' && guests.length < 2)
                  _button(Icons.back_hand_rounded, 'Ask to join as a guest', () async {
                    final r = await app.liveEmit('live:request');
                    app.showToast('${r['error'] ?? 'Asked the host'}', isError: r['error'] != null);
                  }),
                if (pubs.any((p) => p['userId'] != _meId)) _button(Icons.card_giftcard_rounded, 'Send a gift', _giftSheet),
                _button(Icons.favorite_rounded, 'Like', () {
                  _float('❤️');
                  app.socket?.emit('live:like', {'n': 1});
                }),
              ]),
            ]),
          ),
        ]),
      ),
      ),
    );
  }
}

/// One icon travelling across the screen and fading out.
class _Flight extends StatelessWidget {
  final String icon, baseUrl;
  final double size;
  final Offset from, to;
  final bool fromBottomRight;
  const _Flight({super.key, required this.icon, required this.baseUrl, required this.size, required this.from, required this.to, this.fromBottomRight = false});

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: const Duration(milliseconds: 2000),
      curve: Curves.easeOut,
      builder: (context, t, child) {
        final p = Offset.lerp(from, to, t)!;
        final screen = MediaQuery.sizeOf(context);
        final at = fromBottomRight ? Offset(screen.width + p.dx - size, screen.height + p.dy) : p;
        return Positioned(left: at.dx, top: at.dy, child: Opacity(opacity: t < .8 ? 1 : (1 - t) * 5, child: child));
      },
      child: GiftIconWidget(icon: icon, size: size, baseUrl: baseUrl),
    );
  }
}
