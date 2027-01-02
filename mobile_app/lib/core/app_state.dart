import 'server_files.dart';
import 'contacts.dart';
import 'emoji_store.dart';
import 'theme.dart';
import 'fx.dart';
import 'push_service.dart';
import '../widgets/stickers.dart';
import '../widgets/room_fx.dart';
import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:socket_io_client/socket_io_client.dart' as sio;
import 'api_service.dart';
import 'models.dart';
import 'notification_service.dart';
import 'version.dart';

class OpenChatSession {
  final MigRoom room;
  final List<MigMessage> messages = [];

  /// Set while someone is reading older messages, so they are not trimmed from under them.
  bool holdHistory = false;
  final List<MigUser> participants = [];
  final Set<String> typingUsers = {};
  final Map<String, Timer> typingTimers = {};
  final Set<int> seenSyncSeqs = {};
  Map<String, dynamic> roomInfo = const {};
  Map<String, dynamic>? gameState;
  Map<String, dynamic>? teenPattiHand;
  int liveCount;
  int unread = 0;
  int lastSyncSeq = 0;
  int lastMsgId = 0;

  /// Minutes of quiet after which the server removed us; 0 while we are inside.
  int idleMinutes = 0;

  /// Last time a message arrived or the chat was opened; Chats lists the most recent first.
  DateTime lastActivity = DateTime.now();

  OpenChatSession(this.room) : liveCount = room.live;
}

/// A new direct message to announce at the top of the screen.
class DmNotice {
  final int fromId;
  final String from;
  final String text;
  const DmNotice(this.fromId, this.from, this.text);
}

class AppState extends ChangeNotifier {
  final ApiService api = ApiService();
  sio.Socket? _socket;

  bool initialized = false;
  /// Set while the server is under maintenance (staff are let through).
  String? maintenanceMessage;
  /// This build is older than the server still accepts.
  bool mustUpdate = false;
  /// Parts of the app the admin has switched off; their entry points are hidden.
  Map<String, dynamic> features = const {};
  bool isOn(String key) => features[key] != false;
  void _setFeatures(Object? value) {
    if (value is! Map) return;
    final next = Map<String, dynamic>.from(value);
    if (next.toString() == features.toString()) return;
    features = next;
    notifyListeners();
  }

  Future<void> checkAppStatus() async {
    try {
      final r = await api.get('/app/status');
      final m = r['maintenance'] as Map?;
      _setFeatures(r['features']);
      final down = m?['on'] == true && !(me?.isStaff ?? false);
      final old = AppVersion.buildNumber < ((r['minBuild'] as num?)?.toInt() ?? 0);
      final message = down ? '${m?['message'] ?? ''}' : null;
      if (message != maintenanceMessage || old != mustUpdate) {
        final wasDown = maintenanceMessage != null;
        maintenanceMessage = message;
        mustUpdate = old;
        notifyListeners();
        if (wasDown && !down && me != null) _connectSocket();
      }
    } catch (_) {}
  }

  void _enterMaintenance(String message) {
    if (me?.isStaff ?? false) return;
    maintenanceMessage = message;
    closePages?.call();
    notifyListeners();
  }
  bool onboardingSeen = false;
  /// The person's choice about usage analytics; off until they allow it.
  bool analyticsAllowed = false;
  /// The celebration on screen right now, if any.
  Celebration? celebration;

  void _onRoomFx(Map data) {
    final rid = (data['roomId'] as num).toInt();
    if (activeChatRoomId != rid || !isAppForeground) return;
    final kind = (data['kind'] ?? '').toString();
    Fx.play(kind);
    final title = (data['title'] ?? '').toString();
    if (title.isEmpty) return;
    final party = celebration = Celebration(rid, kind, title, (data['subtitle'] ?? '').toString());
    notifyListeners();
    Timer(const Duration(milliseconds: 4000), () {
      if (celebration != party) return;
      celebration = null;
      notifyListeners();
    });
  }

  /// Chat background theme ('' = classic), synced from the server on first chat.
  String chatTheme = '';
  bool _chatThemeLoaded = false;
  Future<void> loadChatTheme() async {
    if (_chatThemeLoaded) return;
    _chatThemeLoaded = true;
    try {
      chatTheme = (await api.get('/extras/theme'))['theme']?.toString() ?? '';
      notifyListeners();
    } catch (_) {
      _chatThemeLoaded = false;
    }
  }

  /// A theme and a plain background cover the same space, so picking a theme clears the background.
  Future<void> setChatTheme(String t) async {
    try {
      await api.put('/extras/theme', {'theme': t});
      chatTheme = t;
      if (t.isNotEmpty) await setChatPref('bg', 'classic');
      notifyListeners();
    } catch (e) {
      showToast(e.toString(), isError: true);
    }
  }

  ThemeMode themeMode = ThemeMode.dark; // Light, Night, or Auto
  double textScale = 1.0; // Text size setting: 0.9 small, 1.0 normal, 1.12 large
  bool eyeComfort = false; // warm, dimmer light for long chats
  String accentKey = 'zokko'; // blue (mivoo default) | orange | green | red | purple
  MigUser? me;
  /// True while the account must confirm its email (compulsory verification) before using the app.
  bool emailGate = false;

  // Navigation state: 0: Home, 1: Friends, 2: Rooms, 3: Chats, 4: Wallet, 5: Me
  int bottomTab = 0;
  int storeInitialTab = 3; // Defaults to Daily Rewards tab when opening Store
  int? activeChatRoomId; // non-null when viewing an open room/DM tab
  Map<String, dynamic>? rewardsSummary;
  /// The Lucky Spin popup is offered once per sign-in.
  bool spinPopupChecked = false;
  List<int> recentRoomIds = [];
  bool isAppForeground = true;
  /// A newer build is available on the server (set by [checkForUpdate]); the shell shows a popup once per version.
  Map<String, dynamic>? availableUpdate;
  Map<String, dynamic> notificationPrefs = {};
  int announcementsRevision = 0;
  String? sessionNotice;
  bool _handlingSessionKick = false;

  // Friends, Alerts & Public Buzz Feed
  List<MigUser> friends = [];
  /// People who follow me that I have not followed back.
  List<Map<String, dynamic>> followBack = [];
  /// Members found in the phone book, each with `contactName`.
  List<Map<String, dynamic>> contactMatches = [];
  bool contactsAllowed = false;
  DateTime? _contactsAt;
  List<MigAlert> alerts = [];
  List<MigAlert> archivedAlerts = [];
  int unreadAlerts = 0;
  List<MigBuzzItem> buzzItems = [];

  // Rooms directory & open multi-tabbed chat sessions
  List<MigRoom> rooms = [];
  final Map<int, int> roomLiveCounts = {};
  final Map<int, OpenChatSession> openChats = {};

  // Live toast/banner & notification navigation streams
  final _toastController = StreamController<({String text, bool isError})>.broadcast();
  Stream<({String text, bool isError})> get toasts => _toastController.stream;

  final _liveAlertController = StreamController<MigAlert>.broadcast();
  Stream<MigAlert> get liveAlerts => _liveAlertController.stream;

  final _navEventController = StreamController<Map<String, dynamic>>.broadcast();
  Stream<Map<String, dynamic>> get navEvents => _navEventController.stream;
  /// A notification tapped before the main screen was up; it opens as soon as it is.
  Map<String, dynamic>? pendingNav;

  final _dmNoticeController = StreamController<DmNotice>.broadcast();
  Stream<DmNotice> get dmNotices => _dmNoticeController.stream;
  List<Map<String, dynamic>> offlineDms = [];

  /// Live 1-v-1 duel (Tic-Tac-Toe, Connect 4, Dice, RPS, Ludo, Bagh-Chal) pushed by the server; null when none.
  final ValueNotifier<Map<String, dynamic>?> duel = ValueNotifier(null);


  final _buzzCommentController = StreamController<int>.broadcast();
  Stream<int> get buzzCommented => _buzzCommentController.stream;

  final _storyController = StreamController<void>.broadcast();
  Stream<void> get storyPosted => _storyController.stream;

  // --- Live video: the list of who is live, and one-shot requests to the server ---
  final _liveController = StreamController<void>.broadcast();
  Stream<void> get liveChanged => _liveController.stream;
  sio.Socket? get socket => _socket;
  void refreshLives() => _liveController.add(null);

  Future<Map<String, dynamic>> liveEmit(String event, [Map<String, dynamic> data = const {}]) {
    final s = _socket;
    if (s == null || !s.connected) return Future.value({'error': 'You are offline'});
    final done = Completer<Map<String, dynamic>>();
    s.emitWithAck(event, data, ack: (r) {
      if (!done.isCompleted) done.complete(r is Map ? Map<String, dynamic>.from(r) : <String, dynamic>{});
    });
    return done.future.timeout(const Duration(seconds: 8), onTimeout: () => {'error': 'No answer from the server'});
  }


  final Map<int, DateTime> _dmOsAt = {};
  /// True the first time a DM in this room asks for an OS notification within 6 s (alert + message arrive together).
  bool _claimDmOsNotice(int roomId) {
    final now = DateTime.now();
    final last = _dmOsAt[roomId];
    if (last != null && now.difference(last).inSeconds < 6) return false;
    _dmOsAt[roomId] = now;
    return true;
  }

  void _announceDm(int fromId, String from, MigMessage msg) {
    if (!isAppForeground || fromId <= 0) return;
    _dmNoticeController.add(DmNotice(fromId, from, msg.imageUrl.isNotEmpty && msg.content.isEmpty ? 'Photo' : stickerText(msg.content)));
  }

  Timer? _friendsDebounce;
  Timer? _keepAliveTimer;
  Timer? _syncTimer;
  String gameChatFilter = 'all'; // 'all' | 'results'
  bool gaSounds = true;
  bool gaChatMsgs = true;

  // ---- Chat appearance (kept on this phone) ----
  String chatStyle = 'normal'; // normal | bubbles
  String chatBg = 'classic'; // see chatBackgrounds in room_menu.dart
  String gameDisplay = 'full'; // full | text
  Set<int> favRoomIds = {};

  /// Game feedback in one word: sound (sounds + vibration), vibrate, off.
  String get gameFeedback => gaSounds ? 'sound' : (Fx.vibration ? 'vibrate' : 'off');

  Future<void> setGameFeedback(String v) async {
    gaSounds = Fx.gameSounds = v == 'sound';
    Fx.vibration = v != 'off';
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('mig33_ga_sounds', gaSounds);
    await prefs.setBool('mig33_vibrate', Fx.vibration);
  }

  Future<void> setChatPref(String key, Object v) async {
    switch (key) {
      case 'style': chatStyle = v as String;
      case 'bg': chatBg = v as String;
      case 'game': gameDisplay = v as String;
    }
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    if (v is bool) {
      await prefs.setBool('mig33_chat_$key', v);
    } else {
      await prefs.setString('mig33_chat_$key', v as String);
    }
  }

  Future<void> loadFavRooms() async {
    try {
      final r = await api.get('/rooms/favs');
      favRoomIds = {for (final i in (r['ids'] as List? ?? const [])) (i as num).toInt()};
      notifyListeners();
    } catch (_) {}
  }

  Future<void> toggleFavRoom(int id) async {
    final on = !favRoomIds.contains(id);
    on ? favRoomIds.add(id) : favRoomIds.remove(id);
    notifyListeners();
    try {
      await api.post('/rooms/$id/fav', {'on': on});
    } catch (_) {
      on ? favRoomIds.remove(id) : favRoomIds.add(id);
      notifyListeners();
    }
  }
  /// Keep the connection alive while minimized so notifications still arrive.
  bool backgroundConnection = true;

  /// Given to MaterialApp so any screen can show a short message.
  final messengerKey = GlobalKey<ScaffoldMessengerState>();

  /// Set by the app: closes pushed pages and sheets so the chat that was just opened is what you see.
  VoidCallback? closePages;

  void showToast(String text, {bool isError = false}) {
    messengerKey.currentState
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text(text.replaceFirst('Exception: ', '')),
        behavior: SnackBarBehavior.floating,
        backgroundColor: isError ? const Color(0xFFB91C1C) : null,
        duration: const Duration(seconds: 3),
      ));
  }

  final Map<int, Object?> _betRounds = {};

  /// A game button was pressed: confirm it, and remember the round for the result sound.
  /// Flappy Run: send this flyer's live score (and whether they crashed) to the server.
  void reportFlappy(int roomId, int score, bool dead) {
    if (roomId <= 0) return;
    _socket?.emit('flappy:score', {'roomId': roomId, 'score': score, 'dead': dead});
  }

  /// Speed Baccarat: ask the server for this player's roadmap, or deal a hand. Always completes.
  Future<Map<String, dynamic>> baccaratEmit(String event, Map<String, dynamic> data) {
    final s = _socket;
    if (s == null) return Future.value({'error': 'Not connected'});
    final c = Completer<Map<String, dynamic>>();
    s.emitWithAck(event, data, ack: (resp) {
      if (!c.isCompleted) c.complete(resp is Map ? Map<String, dynamic>.from(resp) : {'error': 'No response'});
    });
    return c.future.timeout(const Duration(seconds: 12), onTimeout: () => {'error': 'No response — check your connection'});
  }

  void gameCommandSent(int roomId, String command) {
    if (!command.startsWith('!') || command == '!stop') return;
    Fx.play('bet');
    if (command.startsWith('!bet')) _betRounds[roomId] = openChats[roomId]?.gameState?['round'];
  }

  Future<void> setBackgroundConnection(bool val) async {
    backgroundConnection = val;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('mig33_bg_conn', val);
    _syncBackgroundService();
  }

  void _syncBackgroundService() {
    if (me != null && backgroundConnection) {
      NotificationService.instance.startBackgroundConnection();
    } else {
      NotificationService.instance.stopBackgroundConnection();
    }
  }

  Future<void> setFxPref(String key, bool val) async {
    if (key == 'notify') Fx.notifySound = val;
    if (key == 'vibrate') Fx.vibration = val;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(key == 'notify' ? 'mig33_notify_sound' : 'mig33_vibrate', val);
  }

  void _gameSound(int roomId, Map<String, dynamic>? before, Map<String, dynamic>? now) {
    if (now == null || activeChatRoomId != roomId || !isAppForeground) return;
    bool turnIn(Map<String, dynamic>? g) =>
        (g?['state'] == 'playing' && g?['turnUserId'] == me?.id) ||
        (g?['state'] == 'batting' &&
            ((g?['players'] as List?) ?? const []).any((p) => p is Map && p['id'] == me?.id && p['out'] != true && p['batted'] != true));
    final myTurn = turnIn(now);
    final wasTurn = turnIn(before);
    final phaseChanged = before != null && (before['state'] != now['state'] || before['round'] != now['round']);
    if (myTurn && !wasTurn) {
      Fx.play('turn');
    } else if (phaseChanged && (now['state'] == 'betting' || now['state'] == 'joining')) {
      Fx.play('start');
    }
    final reveal = now['reveal'];
    if (phaseChanged && now['state'] == 'reveal' && reveal is Map) {
      final winners = (reveal['winners'] as List?) ?? const [];
      final won = winners.any((w) => w is Map && w['userId'] == me?.id);
      if (won || _betRounds[roomId] == now['round']) {
        // Wait for the cards to finish turning over.
        Timer(const Duration(milliseconds: 4600), () => Fx.play(won ? 'win' : 'lose'));
      }
    }
  }

  Future<void> setGaPref(String key, bool val) async {
    if (key == 'sounds') gaSounds = Fx.gameSounds = val;
    if (key == 'chat') gaChatMsgs = val;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('mig33_ga_$key', val);
  }

  Future<void> bootstrap() async {
    final prefs = await SharedPreferences.getInstance();
    onboardingSeen = prefs.getBool('mig33_onboarding_v2') ?? false;
    analyticsAllowed = prefs.getBool('mig33_analytics') ?? false;
    final savedTheme = prefs.getString('mig33_theme_mode') ?? 'dark';
    textScale = (prefs.getDouble('mig33_text_scale') ?? 1.0).clamp(0.85, 1.2);
    accentKey = prefs.getString('mig33_accent_key') ?? 'zokko';
    if (accentKey == 'blue') accentKey = 'zokko';
    eyeComfort = prefs.getBool('mig33_eye_comfort') ?? false;
    recentRoomIds = (prefs.getStringList('mig33_recent_rooms') ?? []).map((e) => int.tryParse(e) ?? 0).where((e) => e > 0).toList();
    gameChatFilter = prefs.getString('mig33_game_chat_filter') == 'results' ? 'results' : 'all';
    gaSounds = Fx.gameSounds = prefs.getBool('mig33_ga_sounds') ?? true;
    Fx.notifySound = prefs.getBool('mig33_notify_sound') ?? true;
    Fx.vibration = prefs.getBool('mig33_vibrate') ?? true;
    gaChatMsgs = prefs.getBool('mig33_ga_chat') ?? true;
    chatStyle = prefs.getString('mig33_chat_style') == 'bubbles' ? 'bubbles' : 'normal';
    chatBg = prefs.getString('mig33_chat_bg') ?? 'classic';
    gameDisplay = prefs.getString('mig33_chat_game') == 'text' ? 'text' : 'full';
    backgroundConnection = prefs.getBool('mig33_bg_conn') ?? true;
    themeMode = savedTheme == 'light'
        ? ThemeMode.light
        : savedTheme == 'dark'
            ? ThemeMode.dark
            : ThemeMode.system;
    await api.init();
    EmojiStore.I.addListener(notifyListeners);
    unawaited(EmojiStore.I.load(api.baseUrl).then((_) => ServerFiles.I.prefetch([
      ...EmojiStore.I.allPaths,
      for (final r in ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'])
        for (final s in ['S', 'H', 'D', 'C']) 'cards/$r$s.png',
    ])));
    api.onSessionReplaced = (reason) => _handleSessionKicked(reason);
    api.onMaintenance = _enterMaintenance;
    api.onEmailUnverified = () {
      if (me != null && !emailGate) {
        emailGate = true;
        notifyListeners();
      }
    };
    await NotificationService.instance.init(onNotificationTap: handleNotificationTap);

    // Remember-me: the access token may have expired while the app was closed — swap the refresh token.
    if ((api.token == null || api.token!.isEmpty) && api.hasRefresh) {
      await api.refreshSession();
    }
    if (api.token != null && api.token!.isNotEmpty) {
      try {
        Map<String, dynamic> res;
        try {
          res = await api.get('/auth/me');
        } on ApiException catch (e) {
          if (e.statusCode == 401 && e.code != 'SESSION_REPLACED' && await api.refreshSession()) {
            res = await api.get('/auth/me');
          } else {
            rethrow;
          }
        }
        me = MigUser.fromJson(Map<String, dynamic>.from(res['user'] as Map));
        await _checkEmailGate();
        if (!emailGate) await _afterAuth();
      } on ApiException catch (e) {
        if (e.statusCode == 401 || e.statusCode == 403) {
          await api.setToken(null);
          me = null;
        }
      } catch (_) {
        // Offline at launch: keep the saved session instead of signing the user out.
      }
    }
    initialized = true;
    notifyListeners();
  }

  Future<void> loadRoleStyles() async {
    try {
      final res = await api.get('/role-styles');
      MigColors.applyRoleStyles(res['styles'] as Map, api.baseUrl);
      MigColors.roleMembers = Map<String, dynamic>.from(res['members'] as Map? ?? const {});
      MigColors.roleNames = Map<String, dynamic>.from(res['names'] as Map? ?? const {});
      notifyListeners();
    } catch (_) {/* built-in colours and badges stay */}
  }

  Future<void> completeOnboarding() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('mig33_onboarding_v2', true);
    onboardingSeen = true;
    notifyListeners();
  }

  Future<void> setAnalytics(bool on) async {
    analyticsAllowed = on;
    notifyListeners();
    (await SharedPreferences.getInstance()).setBool('mig33_analytics', on);
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    themeMode = mode;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    final v = mode == ThemeMode.light ? 'light' : mode == ThemeMode.dark ? 'dark' : 'auto';
    await prefs.setString('mig33_theme_mode', v);
  }

  Future<void> setTextScale(double v) async {
    textScale = v;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setDouble('mig33_text_scale', v);
  }

  Future<void> setEyeComfort(bool v) async {
    eyeComfort = v;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('mig33_eye_comfort', v);
  }

  Future<void> setAccentKey(String key) async {
    accentKey = key;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('mig33_accent_key', key);
  }

  Future<void> trackVisitedRoom(int roomId) async {
    if (roomId <= 0) return;
    recentRoomIds.remove(roomId);
    recentRoomIds.insert(0, roomId);
    if (recentRoomIds.length > 8) recentRoomIds = recentRoomIds.sublist(0, 8);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList('mig33_recent_rooms', recentRoomIds.map((e) => '$e').toList());
  }

  Future<void> setGameChatFilter(String mode) async {
    gameChatFilter = mode == 'results' ? 'results' : 'all';
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('mig33_game_chat_filter', gameChatFilter);
  }

  /// Asks the server for the newest release; sets [availableUpdate] when its build is ahead of this app.
  Future<void> checkForUpdate() async {
    try {
      final r = await api.get('/releases/latest');
      final build = (r['buildNumber'] as num?)?.toInt() ?? 0;
      if (build > AppVersion.buildNumber && r['apkAvailable'] != false) {
        final prefs = await SharedPreferences.getInstance();
        if (prefs.getInt('mig33_update_dismissed') == build) return;
        availableUpdate = r;
        notifyListeners();
      }
    } catch (_) {}
  }

  Future<void> dismissUpdate() async {
    final build = (availableUpdate?['buildNumber'] as num?)?.toInt() ?? 0;
    availableUpdate = null;
    notifyListeners();
    if (build > 0) (await SharedPreferences.getInstance()).setInt('mig33_update_dismissed', build);
  }

  void onLifecycleChanged(AppLifecycleState state) {
    isAppForeground = state == AppLifecycleState.resumed;
    if (state == AppLifecycleState.resumed && me != null) {
      if (_socket == null) {
        _connectSocket();
      } else if (!_socket!.connected) {
        _socket!.connect();
      } else {
        _rejoinOpenRoomsSilently();
      }
      refreshAlerts();
      refreshFriends();
      checkForUpdate();
      checkAppStatus();
    }
  }

  Map<String, dynamic> _stampGame(Map raw) {
    final map = Map<String, dynamic>.from(raw);
    map['_receivedAt'] = DateTime.now().millisecondsSinceEpoch;
    return map;
  }

  void _bumpSync(OpenChatSession sess, Map<String, dynamic> raw) {
    final msgMap = raw['message'] is Map ? Map<String, dynamic>.from(raw['message'] as Map) : null;
    final sysMap = raw['system'] is Map ? Map<String, dynamic>.from(raw['system'] as Map) : null;
    for (final s in [raw['syncSeq'], msgMap?['syncSeq'], sysMap?['syncSeq']]) {
      final seq = s is num ? s.toInt() : 0;
      if (seq > sess.lastSyncSeq) sess.lastSyncSeq = seq;
    }
    for (final i in [raw['id'], msgMap?['id']]) {
      final id = i is num ? i.toInt() : 0;
      if (id > sess.lastMsgId) sess.lastMsgId = id;
    }
  }

  void _applySyncEvent(OpenChatSession sess, Map<String, dynamic> ev) {
    _bumpSync(sess, ev);
    final seqRaw = ev['syncSeq'] ?? (ev['message'] is Map ? (ev['message'] as Map)['syncSeq'] : null) ?? (ev['system'] is Map ? (ev['system'] as Map)['syncSeq'] : null);
    final seq = seqRaw is num ? seqRaw.toInt() : 0;
    if (seq > 0 && sess.seenSyncSeqs.contains(seq)) return;
    if (seq > 0) sess.seenSyncSeqs.add(seq);
    final kind = (ev['kind'] ?? (ev.containsKey('content') || ev['message'] is Map ? 'message' : (ev['system'] is Map ? 'system' : ''))).toString();
    if (kind == 'message') {
      final msgMap = ev['message'] is Map ? Map<String, dynamic>.from(ev['message'] as Map) : ev;
      if (msgMap['id'] == null && msgMap['content'] == null) return;
      final m = MigMessage.fromJson(msgMap);
      if (!sess.messages.any((x) => x.id == m.id)) {
        sess.messages.add(m);
        _trimMessages(sess);
      }
    } else if (kind == 'system' || kind == 'joined' || kind == 'left') {
      final sysMap = ev['system'] is Map ? Map<String, dynamic>.from(ev['system'] as Map) : ev;
      final txt = (sysMap['text'] ?? ev['text'] ?? '').toString();
      if (txt.isEmpty) return;
      final isPriv = sysMap['private'] == true || ev['private'] == true;
      sess.messages.add(MigMessage(
        id: -(seq > 0 ? seq : DateTime.now().microsecondsSinceEpoch),
        roomId: sess.room.id,
        isSystem: true,
        gameTag: isPriv ? 'private_warn' : '',
        content: txt,
      ));
      _trimMessages(sess);
    }
  }

  void _markIdle(int? roomId, int minutes) {
    final sess = openChats[roomId];
    if (sess == null) return;
    sess.idleMinutes = minutes;
    sess.messages.clear();
    sess.gameState = null;
    notifyListeners();
  }

  void _rejoinOpenRoomsSilently() {
    if (_socket == null || !_socket!.connected || openChats.isEmpty) return;
    final ids = openChats.keys.where((id) => openChats[id]!.idleMinutes == 0).toList();
    final sinceSeqs = <String, int>{};
    final sinceIds = <String, int>{};
    for (final rid in ids) {
      final s = openChats[rid]!;
      sinceSeqs[rid.toString()] = s.lastSyncSeq;
      sinceIds[rid.toString()] = s.lastMsgId;
    }
    _socket!.emitWithAck('room:rejoin', {
      'roomIds': ids,
      'sinceSeqs': sinceSeqs,
      'sinceIds': sinceIds,
    }, ack: (resp) {
      if (resp is! Map) return;
      final games = resp['games'];
      if (games is Map) {
        for (final entry in games.entries) {
          final rid = int.tryParse(entry.key.toString());
          if (rid != null && openChats.containsKey(rid) && entry.value is Map) {
            openChats[rid]!.gameState = _stampGame(entry.value as Map);
          }
        }
      }
      final idle = resp['idle'];
      if (idle is Map) {
        for (final key in idle.keys) {
          _markIdle(int.tryParse('$key'), 45);
        }
      }
      // Dropped from a room while away and let back in: a new visit, so the old messages go.
      final resets = resp['resets'];
      if (resets is Map) {
        for (final entry in resets.entries) {
          final rid = int.tryParse(entry.key.toString());
          final sess = rid != null ? openChats[rid] : null;
          if (sess != null && entry.value == true) {
            sess.messages.clear();
            sess.seenSyncSeqs.clear();
            sess.lastMsgId = 0;
            sess.lastSyncSeq = 0;
            sess.unread = 0;
          }
        }
      }
      final events = resp['events'];
      if (events is Map) {
        for (final entry in events.entries) {
          final rid = int.tryParse(entry.key.toString());
          final sess = rid != null ? openChats[rid] : null;
          if (sess != null && entry.value is List) {
            for (final raw in entry.value as List) {
              if (raw is Map) _applySyncEvent(sess, Map<String, dynamic>.from(raw));
            }
          }
        }
      }
      final histories = resp['histories'];
      if (histories is Map) {
        for (final entry in histories.entries) {
          final rid = int.tryParse(entry.key.toString());
          final sess = rid != null ? openChats[rid] : null;
          if (sess != null && entry.value is List) {
            for (final raw in entry.value as List) {
              if (raw is Map) {
                _applySyncEvent(sess, Map<String, dynamic>.from(raw));
              }
            }
          }
        }
      }
      final participants = resp['participants'];
      if (participants is Map) {
        for (final entry in participants.entries) {
          final rid = int.tryParse(entry.key.toString());
          final sess = rid != null ? openChats[rid] : null;
          if (sess != null && entry.value is List) {
            sess.participants
              ..clear()
              ..addAll((entry.value as List).whereType<Map>().map((p) => MigUser.fromJson(Map<String, dynamic>.from(p))));
          }
        }
      }
      final counts = resp['counts'];
      if (counts is Map) {
        for (final entry in counts.entries) {
          final rid = int.tryParse(entry.key.toString());
          final sess = rid != null ? openChats[rid] : null;
          if (sess != null && entry.value is num) {
            sess.liveCount = (entry.value as num).toInt();
            roomLiveCounts[rid!] = sess.liveCount;
          }
        }
      }
      final latestSeqs = resp['latestSyncSeqs'];
      if (latestSeqs is Map) {
        for (final entry in latestSeqs.entries) {
          final rid = int.tryParse(entry.key.toString());
          final sess = rid != null ? openChats[rid] : null;
          if (sess != null && entry.value is num) {
            final l = (entry.value as num).toInt();
            if (l > sess.lastSyncSeq) sess.lastSyncSeq = l;
          }
        }
      }
      notifyListeners();
    });
  }

  void _syncOpenRoomsOnce() {
    if (_socket == null || !_socket!.connected || openChats.isEmpty) return;
    for (final entry in openChats.entries.toList()) {
      final rid = entry.key;
      final sess = entry.value;
      _socket!.emitWithAck('room:sync', {
        'roomId': rid,
        'sinceSeq': sess.lastSyncSeq,
        'sinceId': sess.lastMsgId,
      }, ack: (resp) {
        if (resp is! Map || resp['ok'] != true) return;
        final target = openChats[rid];
        if (target == null) return;
        if (resp['notPresent'] == true) return; // not inside this room any more: nothing is delivered
        if (resp['game'] is Map) {
          target.gameState = _stampGame(resp['game'] as Map);
        }
        if (resp['events'] is List) {
          for (final raw in resp['events'] as List) {
            if (raw is Map) _applySyncEvent(target, Map<String, dynamic>.from(raw));
          }
        }
        if (resp['participants'] is List) {
          target.participants
            ..clear()
            ..addAll((resp['participants'] as List).whereType<Map>().map((p) => MigUser.fromJson(Map<String, dynamic>.from(p))));
        }
        if (resp['count'] is num) {
          target.liveCount = (resp['count'] as num).toInt();
          roomLiveCounts[rid] = target.liveCount;
        }
        if (resp['latestSyncSeq'] is num) {
          final l = (resp['latestSyncSeq'] as num).toInt();
          if (l > target.lastSyncSeq) target.lastSyncSeq = l;
        }
        notifyListeners();
      });
    }
  }

  Future<void> uploadAvatarBytes(List<int> bytes, {String mime = 'image/jpeg'}) async {
    final dataUrl = 'data:$mime;base64,${base64Encode(bytes)}';
    final res = await api.post('/users/me/avatar-upload', {'image': dataUrl});
    if (res['user'] is Map) {
      me = MigUser.fromJson(Map<String, dynamic>.from(res['user'] as Map));
      notifyListeners();
    } else {
      await refreshMe();
    }
  }

  Map<String, dynamic> _collectClientMeta() {
    if (!analyticsAllowed) {
      return {
        'platform': !kIsWeb && Platform.isAndroid ? 'android' : !kIsWeb && Platform.isIOS ? 'ios' : 'web',
        'appVersion': 'v${AppVersion.version}',
        'analytics': false,
      };
    }
    String platform = 'web';
    String os = '';
    if (!kIsWeb) {
      if (Platform.isAndroid) {
        platform = 'android';
        os = 'Android ${Platform.operatingSystemVersion}';
      } else if (Platform.isIOS) {
        platform = 'ios';
        os = 'iOS ${Platform.operatingSystemVersion}';
      } else {
        platform = Platform.operatingSystem;
        os = Platform.operatingSystemVersion;
      }
    }
    String screenRes = '';
    String language = '';
    try {
      final d = WidgetsBinding.instance.platformDispatcher;
      language = d.locale.toLanguageTag();
      if (d.views.isNotEmpty) {
        final sz = d.views.first.physicalSize;
        screenRes = '${sz.width.round()}x${sz.height.round()}';
      }
    } catch (_) {}
    final now = DateTime.now();
    final off = now.timeZoneOffset;
    final sign = off.isNegative ? '-' : '+';
    final hrs = off.inHours.abs().toString().padLeft(2, '0');
    final mins = (off.inMinutes.abs() % 60).toString().padLeft(2, '0');
    final tz = '${now.timeZoneName} (UTC$sign$hrs:$mins)';
    return {
      'analytics': true,
      'platform': platform,
      'os': os.length > 60 ? os.substring(0, 60) : os,
      'browser': platform == 'android' ? 'mivoo Android App' : 'mivoo App',
      'appVersion': 'v${AppVersion.version}',
      'screenRes': screenRes,
      'language': language,
      'timezone': tz,
    };
  }

  Future<void> _handleSessionKicked(String reason) async {
    if (_handlingSessionKick || me == null) return;
    _handlingSessionKick = true;
    final msg = reason.isNotEmpty
        ? reason
        : 'You were signed out. Please log in again.';
    sessionNotice = msg;
    await logout(notifyServer: false, keepNotice: true);
    showToast(msg, isError: true);
    Future.delayed(const Duration(seconds: 2), () {
      _handlingSessionKick = false;
    });
  }

  Future<void> _startSession(Map<String, dynamic> res, bool remember) async {
    await api.saveSession(res, remember: remember);
    me = MigUser.fromJson(Map<String, dynamic>.from(res['user'] as Map));
    await _checkEmailGate();
    if (!emailGate) await _afterAuth();
    notifyListeners();
  }

  Future<void> _checkEmailGate() async {
    emailGate = false;
    final u = me;
    if (u == null || u.emailVerified || u.isBot) return;
    try {
      emailGate = (await api.get('/auth/config'))['emailVerification'] == true;
    } catch (_) {}
  }

  /// Called by the verify screen once the server accepted the code.
  Future<void> emailVerified(String email) async {
    try {
      final res = await api.get('/auth/me');
      me = MigUser.fromJson(Map<String, dynamic>.from(res['user'] as Map));
    } catch (_) {}
    emailGate = false;
    spinPopupChecked = false;
    notifyListeners();
    unawaited(_afterAuth());
  }

  Future<void> login(String loginStr, String password, {bool remember = true}) async {
    sessionNotice = null;
    final res = await api.post('/auth/login', {
      'login': loginStr.trim(),
      'password': password,
      'remember': remember,
      'client': _collectClientMeta(),
    });
    await _startSession(res, remember);
  }

  /// Step 1 of sign-up. Returns the server reply: `verify: true` means a code was emailed;
  /// otherwise the account exists already and [finishSession] must be called with the reply.
  Future<Map<String, dynamic>> register(Map<String, dynamic> data) async {
    sessionNotice = null;
    return api.post('/auth/register', {...data, 'remember': true, 'client': _collectClientMeta()});
  }

  /// Returns the new session; call [finishSession] to enter the app (lets the UI play a welcome animation first).
  Future<Map<String, dynamic>> verifyRegistration(String email, String code) {
    return api.post('/auth/verify', {
      'email': email,
      'code': code,
      'remember': true,
      'client': _collectClientMeta(),
    });
  }

  Future<void> finishSession(Map<String, dynamic> res) => _startSession(res, true);

  /// Exit (or sign out): the only time the app takes you out of all your rooms.
  Future<void> leaveAllRooms() async {
    if (_socket == null || !_socket!.connected) return;
    final done = Completer<void>();
    _socket!.emitWithAck('rooms:exit', {}, ack: (_) {
      if (!done.isCompleted) done.complete();
    });
    await done.future.timeout(const Duration(seconds: 2), onTimeout: () {});
    openChats.clear();
    activeChatRoomId = null;
    notifyListeners();
  }

  Future<void> logout({bool notifyServer = true, bool keepNotice = false}) async {
    if (notifyServer) await leaveAllRooms();
    if (notifyServer && api.token != null && api.token!.isNotEmpty) {
      try {
        await PushService.instance.unregister(api);
        await api.post('/auth/logout');
      } catch (_) {}
    }
    _disconnectSocket();
    spinPopupChecked = false;
    NotificationService.instance.stopBackgroundConnection();
    openChats.clear();
    activeChatRoomId = null;
    friends = [];
    followBack = [];
    contactMatches = [];
    _contactsAt = null;
    alerts = [];
    unreadAlerts = 0;
    rooms = [];
    me = null;
    bottomTab = 0;
    if (!keepNotice) sessionNotice = null;
    await api.setToken(null);
    notifyListeners();
  }

  Future<void> _afterAuth() async {
    unawaited(loadFavRooms());
    unawaited(PushService.instance.register(api, onOpen: handleNotificationTap));
    unawaited(loadRoleStyles());
    _connectSocket();
    NotificationService.instance.requestPermission().then((_) => _syncBackgroundService());
    api.post('/auth/telemetry', _collectClientMeta()).catchError((_) => <String, dynamic>{});
    await Future.wait([
      refreshFriends(),
      refreshRooms(),
      refreshAlerts(),
      refreshBuzz(),
      refreshRewards(),
      refreshNotificationPrefs(),
    ]);
  }

  Future<void> refreshNotificationPrefs() async {
    if (me == null) return;
    try {
      final res = await api.get('/community/settings');
      notificationPrefs = Map<String, dynamic>.from((res['notifications'] as Map?) ?? {});
      notifyListeners();
    } catch (_) {}
  }

  Future<void> updateNotificationPref(String key, bool val) async {
    notificationPrefs[key] = val;
    notifyListeners();
    if (key == 'push_enabled' && val) {
      await NotificationService.instance.requestPermission();
    }
    try {
      await api.patch('/community/settings', {'notifications': {key: val}});
    } catch (_) {}
  }

  bool _shouldDeliverOsNotification(String type) {
    // Coins, DMs, announcements, and system notices always deliver.
    if (type == 'credit' || type == 'dm' || type == 'system' || type == 'announcement') {
      return true;
    }
    if (notificationPrefs['push_enabled'] == false) return false;
    const map = {
      'gift': 'gifts_received',
      'follow': 'new_followers',
      'friend_request': 'new_followers',
      'friend_accept': 'new_followers',
      'footprint': 'profile_visits',
      'mention': 'mentions',
      'buzz_like': 'comment_like',
      'buzz_comment': 'post_comments',
      'buzz_repost': 'post_reposts',
      'level_up': 'achievements',
      'achievement': 'achievements',
      'live_started': 'live_started',
      'post_suggestion': 'post_suggestions',
    };
    final k = map[type];
    if (k != null && notificationPrefs[k] == false) return false;
    return true;
  }

  Future<void> handleNotificationTap(Map<String, dynamic> raw) async {
    // A push from the server carries its numbers as text.
    final payload = Map<String, dynamic>.from(raw);
    for (final key in ['alertId', 'roomId', 'fromId', 'buzzId']) {
      if (payload[key] is String) payload[key] = int.tryParse(payload[key] as String);
    }
    if (payload['dm'] == '1') payload['type'] = 'dm';
    final alertId = payload['alertId'] is num ? (payload['alertId'] as num).toInt() : null;
    if (alertId != null && alertId > 0) {
      markAlertRead(alertId);
    }
    final type = (payload['type'] ?? '').toString();
    final roomId = payload['roomId'] is num ? (payload['roomId'] as num).toInt() : null;
    final fromId = payload['fromId'] is num ? (payload['fromId'] as num).toInt() : null;

    if (type == 'dm' || type == 'beam_accept') {
      if (fromId != null && fromId > 0) {
        await openDmWith(fromId);
        return;
      }
      if (roomId != null && roomId > 0) {
        await openRoomById(roomId);
        return;
      }
    }
    if (type == 'mention' && roomId != null && roomId > 0) {
      await openRoomById(roomId);
      return;
    }
    if (_navEventController.hasListener) {
      _navEventController.add(payload);
    } else {
      pendingNav = payload;
    }
  }

  Future<void> refreshRewards() async {
    if (me == null) return;
    try {
      rewardsSummary = await api.get('/store/rewards');
      notifyListeners();
    } catch (_) {}
  }

  Future<void> refreshBuzz({String filter = 'all'}) async {
    if (me == null) return;
    try {
      final res = await api.get('/buzz?filter=$filter&limit=60');
      buzzItems = ((res['items'] as List?) ?? [])
          .whereType<Map>()
          .map((e) => MigBuzzItem.fromJson(Map<String, dynamic>.from(e)))
          .toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> toggleBuzzLike(int id) async {
    try {
      final res = await api.post('/buzz/$id/like');
      final likes = (res['likes'] is num) ? (res['likes'] as num).toInt() : 0;
      final liked = res['likedByMe'] == true;
      buzzItems = buzzItems.map((b) => b.id == id ? b.copyWith(likes: likes, likedByMe: liked) : b).toList();
      notifyListeners();
    } catch (e) {
      showToast(e.toString(), isError: true);
    }
  }

  Future<void> postBuzzShoutout(String text) async {
    await api.post('/buzz', {'text': text});
    await refreshBuzz();
  }

  /// Follow someone (back). Returns true when that made you friends.
  Future<bool> follow(int userId) async {
    final res = await api.post('/social/follow/$userId');
    await refreshFriends();
    await refreshAlerts();
    return res['relation'] is Map && res['relation']['friend'] == true;
  }

  Future<void> updateStatus(String status, String statusMessage) async {
    final normalized = status == 'busy' ? 'dnd' : status;
    await api.post('/users/me/status', {'status': normalized, 'statusMessage': statusMessage});
    _socket?.emit('status:set', {'status': normalized, 'statusMessage': statusMessage});
    await refreshMe();
  }

  Future<void> refreshMe() async {
    if (me == null) return;
    try {
      final res = await api.get('/auth/me');
      me = MigUser.fromJson(Map<String, dynamic>.from(res['user'] as Map));
      notifyListeners();
    } catch (_) {}
  }

  /// Looks the phone book up by itself once the person has allowed it. [ask] shows the dialog.
  Future<void> loadContactMatches({bool ask = false, bool force = false}) async {
    if (me == null) return;
    final allowed = ask ? await PhoneBook.ask() : await PhoneBook.granted();
    contactsAllowed = allowed;
    notifyListeners();
    if (!allowed) return;
    final last = _contactsAt;
    if (!force && !ask && last != null && DateTime.now().difference(last) < const Duration(minutes: 30)) return;
    _contactsAt = DateTime.now();
    try {
      final names = await PhoneBook.read();
      if (names.isEmpty) {
        contactMatches = [];
      } else {
        final res = await api.post('/friends/contacts', {'numbers': names.keys.take(2000).toList()});
        contactMatches = ((res['users'] as List?) ?? [])
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e)..['contactName'] = names[e['number']] ?? '')
            .toList();
      }
      notifyListeners();
    } catch (_) {
      _contactsAt = null; // try again next time
    }
  }

  Future<void> followContact(Map<String, dynamic> u) async {
    final friends = await follow((u['id'] as num).toInt());
    u['relation'] = friends ? 'friend' : 'following';
    notifyListeners();
  }

  Future<void> refreshFriends() async {
    if (me == null) return;
    try {
      final res = await api.get('/friends');
      friends = ((res['friends'] as List?) ?? [])
          .whereType<Map>()
          .map((e) => MigUser.fromJson(Map<String, dynamic>.from(e)))
          .toList();
      followBack = ((res['followBack'] as List?) ?? [])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> refreshRooms() async {
    if (me == null) return;
    try {
      final res = await api.get('/rooms');
      rooms = ((res['rooms'] as List?) ?? [])
          .whereType<Map>()
          .map((e) => MigRoom.fromJson(Map<String, dynamic>.from(e)))
          .toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> refreshAlerts() async {
    if (me == null) return;
    try {
      final res = await api.get('/friends/alerts?includeArchived=1');
      alerts = ((res['alerts'] as List?) ?? [])
          .whereType<Map>()
          .map((e) => MigAlert.fromJson(Map<String, dynamic>.from(e)))
          .toList();
      archivedAlerts = ((res['archived'] as List?) ?? [])
          .whereType<Map>()
          .map((e) => MigAlert.fromJson(Map<String, dynamic>.from(e)))
          .toList();
      unreadAlerts = alerts.where((a) => !a.isRead).length;
      notifyListeners();
    } catch (_) {}
  }

  Future<void> archiveAlert(int alertId) async {
    final idx = alerts.indexWhere((a) => a.id == alertId);
    if (idx >= 0) {
      final item = alerts.removeAt(idx);
      archivedAlerts.insert(0, MigAlert(id: item.id, type: item.type, body: item.body, isRead: true, createdAt: item.createdAt));
    }
    unreadAlerts = alerts.where((x) => !x.isRead).length;
    notifyListeners();
    try {
      await api.post('/friends/alerts/$alertId/archive');
    } catch (_) {}
  }

  Future<void> unarchiveAlert(int alertId) async {
    final idx = archivedAlerts.indexWhere((a) => a.id == alertId);
    if (idx >= 0) {
      final item = archivedAlerts.removeAt(idx);
      alerts.insert(0, item);
    }
    unreadAlerts = alerts.where((x) => !x.isRead).length;
    notifyListeners();
    try {
      await api.post('/friends/alerts/$alertId/unarchive');
    } catch (_) {}
  }

  Future<void> markAlertsRead() async {
    if (unreadAlerts == 0) return;
    try {
      await api.post('/friends/alerts/read');
      unreadAlerts = 0;
      alerts = alerts
          .map((a) => MigAlert(
                id: a.id,
                type: a.type,
                body: a.body,
                isRead: true,
                createdAt: a.createdAt,
              ))
          .toList();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> markAlertRead(int alertId) async {
    final idx = alerts.indexWhere((a) => a.id == alertId);
    if (idx < 0 || alerts[idx].isRead) return;
    final a = alerts[idx];
    alerts[idx] = MigAlert(id: a.id, type: a.type, body: a.body, isRead: true, createdAt: a.createdAt);
    unreadAlerts = alerts.where((x) => !x.isRead).length;
    notifyListeners();
    try {
      await api.post('/friends/alerts/$alertId/read');
    } catch (_) {}
  }

  Future<void> deleteAlert(int alertId) async {
    alerts.removeWhere((a) => a.id == alertId);
    unreadAlerts = alerts.where((x) => !x.isRead).length;
    notifyListeners();
    try {
      await api.delete('/friends/alerts/$alertId');
    } catch (_) {}
  }

  Future<void> clearAlerts({bool all = false}) async {
    try {
      await api.delete(all ? '/friends/alerts?all=1' : '/friends/alerts');
      if (all) {
        alerts = [];
      } else {
        alerts.removeWhere((a) => a.isRead);
      }
      unreadAlerts = alerts.where((x) => !x.isRead).length;
      notifyListeners();
    } catch (_) {}
  }

  Future<void> openRoomById(int roomId, {bool isDm = false, int? peerId, String? peerName}) async {
    if (openChats.containsKey(roomId)) {
      switchToChat(roomId);
      return;
    }
    if (isDm && peerId != null && peerId > 0) {
      await openDmWith(peerId);
      return;
    }
    await refreshRooms();
    final match = rooms.where((r) => r.id == roomId).firstOrNull;
    if (match != null) {
      await openRoom(match);
    } else if (isDm) {
      await openRoom(MigRoom(
        id: roomId,
        slug: 'dm-$roomId',
        name: (peerName ?? 'user').replaceFirst(RegExp(r'^@'), ''),
        icon: '✉️',
        isDm: true,
        peerId: peerId,
      ));
    } else {
      showToast('Room is no longer available', isError: true);
    }
  }

  // --- Navigation helpers ---------------------------------------------------
  void selectBottomTab(int idx) {
    activeChatRoomId = null;
    bottomTab = idx.clamp(0, 5);
    notifyListeners();
  }

  void switchToChat(int roomId) {
    if (!openChats.containsKey(roomId)) return;
    closePages?.call();
    activeChatRoomId = roomId;
    openChats[roomId]!.unread = 0;
    notifyListeners();
  }

  void switchAdjacentChat(int delta) {
    if (openChats.length < 2 || activeChatRoomId == null) return;
    final keys = openChats.keys.toList();
    final idx = keys.indexOf(activeChatRoomId!);
    if (idx < 0) return;
    final nextIdx = (idx + delta + keys.length) % keys.length;
    switchToChat(keys[nextIdx]);
  }

  /// [activate] false opens the chat in the background, without leaving the current screen.
  Future<bool> openRoom(MigRoom room, {bool activate = true}) async {
    if (openChats.containsKey(room.id) && openChats[room.id]!.idleMinutes == 0) {
      if (activate) switchToChat(room.id);
      return true;
    }

    final completer = Completer<Map<String, dynamic>>();
    if (_socket == null || !_socket!.connected) {
      showToast('Reconnecting to mivoo...', isError: true);
      _connectSocket();
      return false;
    }

    _socket!.emitWithAck('room:join', {'roomId': room.id}, ack: (resp) {
      if (!completer.isCompleted) {
        completer.complete(resp is Map ? Map<String, dynamic>.from(resp) : {'ok': true});
      }
    });

    final ack = await completer.future.timeout(
      const Duration(seconds: 6),
      onTimeout: () => {'error': 'Room join timed out'},
    );

    if (ack['error'] != null) {
      showToast(ack['error'].toString(), isError: true);
      return false;
    }

    final rInfo = ack['roomInfo'] is Map ? Map<String, dynamic>.from(ack['roomInfo'] as Map) : const <String, dynamic>{};
    final resolvedIsDm = room.isDm || rInfo['isDm'] == true;
    final resolvedName = resolvedIsDm
        ? (rInfo['name']?.toString().isNotEmpty == true ? rInfo['name'].toString() : room.name).replaceFirst(RegExp(r'^@'), '')
        : room.name;
    final session = OpenChatSession(room.copyWith(
      name: resolvedName,
      icon: resolvedIsDm ? '✉️' : room.icon,
      isDm: resolvedIsDm,
      peerId: rInfo['peerId'] is num ? (rInfo['peerId'] as num).toInt() : room.peerId,
      peerRole: rInfo['peerRole']?.toString() ?? room.peerRole,
      capacity: (ack['capacity'] is num) ? (ack['capacity'] as num).toInt() : room.capacity,
      live: (ack['count'] is num) ? (ack['count'] as num).toInt() : room.live,
    ));
    if (ack['game'] is Map) {
      session.gameState = _stampGame(ack['game'] as Map);
    }
    if (!resolvedIsDm && rInfo.isNotEmpty) {
      session.roomInfo = rInfo;
    }
    final hist = ack['history'];
    if (hist is List) {
      for (final raw in hist) {
        if (raw is Map) {
          final map = Map<String, dynamic>.from(raw);
          _bumpSync(session, map);
          session.messages.add(MigMessage.fromJson(map));
        }
      }
    }
    final recEvents = ack['recentEvents'];
    if (recEvents is List) {
      for (final raw in recEvents) {
        if (raw is Map) _applySyncEvent(session, Map<String, dynamic>.from(raw));
      }
    }
    if (ack['latestSyncSeq'] is num) {
      final l = (ack['latestSyncSeq'] as num).toInt();
      if (l > session.lastSyncSeq) session.lastSyncSeq = l;
    }
    if (ack['participants'] is List) {
      session.participants
        ..clear()
        ..addAll((ack['participants'] as List).whereType<Map>().map((p) => MigUser.fromJson(Map<String, dynamic>.from(p))));
    }
    if (ack['count'] is num) {
      final c = (ack['count'] as num).toInt();
      session.liveCount = c;
      roomLiveCounts[room.id] = c;
    }
    // opened twice at once (two quick messages): keep the first one
    if (!activate && openChats.containsKey(room.id)) return true;
    openChats[room.id] = session;
    if (activate) {
      closePages?.call();
      activeChatRoomId = room.id;
    } else {
      session.unread = 1;
    }
    if (!room.isDm) trackVisitedRoom(room.id);
    notifyListeners();
    if (!room.isDm) {
      _loadParticipants(room.id);
    }
    return true;
  }

  Future<void> _loadParticipants(int roomId) async {
    try {
      final data = await api.get('/rooms/$roomId/participants');
      final sess = openChats[roomId];
      if (sess == null) return;
      sess.participants
        ..clear()
        ..addAll(((data['participants'] as List?) ?? [])
            .whereType<Map>()
            .map((p) => MigUser.fromJson(Map<String, dynamic>.from(p))));
      if (data['count'] is num) sess.liveCount = (data['count'] as num).toInt();
      notifyListeners();
    } catch (_) {}
  }

  Future<bool> openDmWith(int userId, {bool activate = true}) async {
    try {
      final res = await api.post('/rooms/dm', {'userId': userId});
      final room = MigRoom.fromJson(Map<String, dynamic>.from(res['room'] as Map));
      return await openRoom(room, activate: activate);
    } catch (e) {
      showToast(e.toString(), isError: true);
      return false;
    }
  }

  // Rooms we were removed from for inactivity; the shell tells the person.
  void closeRoom(int roomId) {
    final sess = openChats.remove(roomId);
    if (sess != null) {
      for (final t in sess.typingTimers.values) {
        t.cancel();
      }
      sess.typingTimers.clear();
    }
    _socket?.emit('room:leave', {'roomId': roomId});
    if (activeChatRoomId == roomId) {
      activeChatRoomId = openChats.isNotEmpty ? openChats.keys.last : null;
    }
    notifyListeners();
  }

  void sendMessage(
    int roomId,
    String content, {
    Map<String, dynamic>? replyTo,
    String imageUrl = '',
    void Function(String? err)? onDone,
  }) {
    final trimmed = content.trim();
    if (trimmed.isEmpty && imageUrl.isEmpty) return;
    final payload = <String, dynamic>{'roomId': roomId, 'content': trimmed};
    if (imageUrl.isNotEmpty) payload['imageUrl'] = imageUrl;
    if (replyTo != null && (replyTo['username'] ?? '').toString().isNotEmpty) {
      payload['replyTo'] = replyTo;
    }
    _socket?.emitWithAck('message:send', payload, ack: (resp) {
      if (resp is Map && resp['error'] != null) {
        final err = resp['error'].toString();
        showToast(err, isError: true);
        onDone?.call(err);
      } else {
        onDone?.call(null);
      }
    });
  }

  void sendTyping(int roomId, bool isTyping) {
    final sess = openChats[roomId];
    if (sess == null || !sess.room.isDm) return;
    _socket?.emit('typing', {'roomId': roomId, 'isTyping': isTyping});
  }

  void reactMessage(int messageId, String emoji, {int? roomId}) {
    final payload = <String, dynamic>{'messageId': messageId, 'emoji': emoji};
    if (roomId != null) payload['roomId'] = roomId;
    _socket?.emit('message:react', payload);
  }

  Future<void> quickPlayInLobby(String command) async {
    await refreshRooms();
    final lobby = rooms.firstWhere(
      (r) => r.slug == 'lobby',
      orElse: () => rooms.firstWhere((r) => !r.isDm, orElse: () => rooms.first),
    );
    final ok = await openRoom(lobby);
    if (ok) {
      Future.delayed(const Duration(milliseconds: 350), () {
        sendMessage(lobby.id, command);
      });
    }
  }

  // --- Socket.IO lifecycle --------------------------------------------------
  void _connectSocket() {
    _disconnectSocket();
    final token = api.token;
    if (token == null || token.isEmpty) return;

    final socket = sio.io(
      api.baseUrl,
      sio.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .setAuth({'token': token, 'client': 'android'})
          .enableReconnection()
          .setReconnectionAttempts(999999)
          .setReconnectionDelay(1000)
          .setReconnectionDelayMax(5000)
          .build(),
    );

    _keepAliveTimer?.cancel();
    _keepAliveTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (_socket?.connected == true) _socket!.emit('session:ping');
    });
    _syncTimer?.cancel();
    _syncTimer = Timer.periodic(const Duration(seconds: 12), (_) {
      _syncOpenRoomsOnce();
    });

    socket.onConnect((_) {
      refreshLives();
      // Silently re-attach any open rooms & refresh alerts after reconnect / resume!
      _rejoinOpenRoomsSilently();
      refreshAlerts();
      socket.emitWithAck('duel:state', {}, ack: (r) {
        if (r is Map && r['duel'] is Map) duel.value = Map<String, dynamic>.from(r['duel'] as Map);
      });
    });

    socket.on('duel:state', (data) {
      if (data is Map) duel.value = Map<String, dynamic>.from(data);
    });

    socket.onConnectError((err) {
      final s = err.toString();
      if (s.contains('session_replaced')) {
        _handleSessionKicked('You were signed out. Please log in again.');
      } else if (s.contains('unauthorized')) {
        logout(notifyServer: false);
      }
    });

    socket.on('app:features', _setFeatures);
    socket.on('maintenance', (data) => _enterMaintenance(data is Map ? '${data['message'] ?? ''}' : ''));

    socket.on('session:kicked', (data) {
      final reason = (data is Map && data['reason'] != null)
          ? data['reason'].toString()
          : 'You were signed out. Please log in again.';
      _handleSessionKicked(reason);
    });

    socket.on('friend:status', (_) {
      _friendsDebounce?.cancel();
      _friendsDebounce = Timer(const Duration(milliseconds: 350), refreshFriends);
    });

    socket.on('friend:update', (_) => refreshFriends());
    socket.on('roles:changed', (_) => loadRoleStyles());
    socket.on('styles:update', (data) {
      if (data is! Map) return;
      MigColors.applyRoleStyles(data, api.baseUrl);
      notifyListeners();
    });

    socket.on('mikAlert', (data) {
      if (data is Map) {
        final a = MigAlert.fromJson(Map<String, dynamic>.from(data));
        alerts.removeWhere((x) => x.id == a.id);
        alerts.insert(0, a);
        unreadAlerts = alerts.where((x) => !x.isRead).length;
        notifyListeners();

        // One notification per alert: a banner while the app is open, an OS notification only while it is not.
        if (isAppForeground) {
          // DMs already raise their own banner via dm:incoming.
          if (a.type != 'dm') _liveAlertController.add(a);
        } else if (_shouldDeliverOsNotification(a.type)) {
          final rid = (a.body['roomId'] as num?)?.toInt() ?? 0;
          if (a.type != 'dm' || _claimDmOsNotice(rid)) {
            NotificationService.instance.showForAlert(a);
          }
        }

        // Keep dependent UI state fresh automatically
        if (a.type == 'follow' || a.type == 'friend_request' || a.type == 'friend_accept') {
          refreshFriends();
        } else if (a.type == 'gift' || a.type == 'credit' || a.type == 'level_up') {
          refreshMe();
        } else if (a.type == 'announcement') {
          announcementsRevision++;
          notifyListeners();
        }
      }
    });

    socket.on('announcement:new', (_) {
      announcementsRevision++;
      notifyListeners();
    });
    socket.on('announcement:updated', (_) {
      announcementsRevision++;
      notifyListeners();
    });
    socket.on('announcement:deleted', (_) {
      announcementsRevision++;
      notifyListeners();
    });

    socket.on('xp', (data) {
      if (data is Map && me != null) {
        final m = Map<String, dynamic>.from(data);
        me = me!.copyWith(
          xp: (m['xp'] is num) ? (m['xp'] as num).toInt() : me!.xp,
          level: (m['level'] is num) ? (m['level'] as num).toInt() : me!.level,
          progress: m,
        );
        notifyListeners();
      }
    });

    socket.on('credit', (data) {
      if (data is Map && me != null && data['mikCredit'] is num) {
        me = me!.copyWith(mikCredit: (data['mikCredit'] as num).toInt());
        notifyListeners();
      }
    });

    socket.on('levelup', (data) {
      if (data is Map && me != null) {
        final lvl = (data['level'] is num) ? (data['level'] as num).toInt() : me!.level;
        me = me!.copyWith(level: lvl);
        refreshMe();
      }
    });

    socket.on('achievement', (_) {});

    socket.on('gift:received', (_) => refreshMe());
    socket.on('profile-updated', (_) => refreshMe());

    // Rooms this device is still in (after the app was closed by the system or restarted).
    socket.on('rooms:held', (data) async {
      if (data is! List) return;
      for (final raw in data.whereType<Map>()) {
        await openRoom(MigRoom.fromJson(Map<String, dynamic>.from(raw)), activate: false);
      }
    });

    socket.on('dm:incoming', (data) {
      if (data is Map && data['room'] is Map && data['message'] is Map) {
        final room = MigRoom.fromJson(Map<String, dynamic>.from(data['room'] as Map));
        final msg = MigMessage.fromJson(Map<String, dynamic>.from(data['message'] as Map));
        final sess = openChats[room.id];
        if (sess != null) {
          if (!sess.messages.any((x) => x.id == msg.id)) {
            sess.messages.add(msg);
            if (activeChatRoomId != room.id) sess.unread++;
            notifyListeners();
          } else {
            return;
          }
        }
        if (activeChatRoomId != room.id) _announceDm(room.peerId ?? msg.userId ?? 0, room.name, msg);
        if (sess == null) openRoom(room, activate: false);
      }
    });

    socket.on('story:new', (_) => _storyController.add(null));
    socket.on('live:changed', (_) => refreshLives());

    socket.on('room:entry', (data) {
      if (data is! Map || data['roomId'] is! num) return;
      final rid = (data['roomId'] as num).toInt();
      if (activeChatRoomId != rid || !isAppForeground) return;
      _onRoomFx({'roomId': rid, 'kind': 'entry', 'title': '✨ ${data['name']} has arrived', 'subtitle': ''});
    });

    socket.on('room:fx', (data) {
      if (data is Map && data['roomId'] is num) _onRoomFx(data);
    });

    socket.on('buzz:comment', (data) {
      if (data is Map && data['id'] is num) {
        final id = (data['id'] as num).toInt();
        final n = (data['comments'] is num) ? (data['comments'] as num).toInt() : 0;
        buzzItems = buzzItems.map((b) => b.id == id ? b.copyWith(comments: n) : b).toList();
        _buzzCommentController.add(id);
        notifyListeners();
      }
    });

    // Messages that arrived while offline; the shell shows them in a popup.
    socket.on('dm:offline', (data) {
      if (data is! List || data.isEmpty) return;
      offlineDms = data.whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList();
      notifyListeners();
    });

    socket.on('room:created', (_) => refreshRooms());

    socket.on('room:deleted', (data) {
      if (data is Map && data['roomId'] is num) {
        closeRoom((data['roomId'] as num).toInt());
      }
      refreshRooms();
    });

    socket.on('room:count', (data) {
      if (data is Map && data['roomId'] is num) {
        final rid = (data['roomId'] as num).toInt();
        final live = (data['live'] is num) ? (data['live'] as num).toInt() : 0;
        roomLiveCounts[rid] = live;
        rooms = rooms.map((r) => r.id == rid ? r.copyWith(live: live) : r).toList();
        if (openChats.containsKey(rid)) openChats[rid]!.liveCount = live;
        notifyListeners();
      }
    });

    socket.on('room:participants', (data) {
      if (data is Map && data['roomId'] is num) {
        final rid = (data['roomId'] as num).toInt();
        final sess = openChats[rid];
        if (sess != null) {
          sess.participants
            ..clear()
            ..addAll(((data['participants'] as List?) ?? [])
                .whereType<Map>()
                .map((p) => MigUser.fromJson(Map<String, dynamic>.from(p))));
          if (data['count'] is num) sess.liveCount = (data['count'] as num).toInt();
          notifyListeners();
        }
      }
    });

    socket.on('room:system', (data) {
      if (data is Map && data['roomId'] is num) {
        final rid = (data['roomId'] as num).toInt();
        final sess = openChats[rid];
        if (sess != null) {
          _bumpSync(sess, Map<String, dynamic>.from(data));
          final isPriv = data['private'] == true;
          final rawTxt = (data['text'] ?? '').toString();
          sess.messages.add(MigMessage(
            id: -DateTime.now().microsecondsSinceEpoch,
            roomId: rid,
            isSystem: true,
            gameTag: isPriv ? (data['kind'] == 'gift' ? 'private_gift' : 'private_warn') : '',
            content: rawTxt,
          ));
          _trimMessages(sess);
          notifyListeners();
        }
      }
    });

    socket.on('room:purge', (data) {
      if (data is Map && data['roomId'] is num && data['userId'] is num) {
        final rid = (data['roomId'] as num).toInt();
        final uid = (data['userId'] as num).toInt();
        final sess = openChats[rid];
        if (sess != null) {
          sess.messages.removeWhere((m) => !m.isSystem && m.userId == uid);
          notifyListeners();
        }
      }
    });

    socket.on('message:new', (data) {
      if (data is Map) {
        final raw = Map<String, dynamic>.from(data);
        final msg = MigMessage.fromJson(raw);
        final sess = openChats[msg.roomId];
        if (sess != null) {
          _bumpSync(sess, raw);
          final senderName = msg.author?.username ?? '';
          if (senderName.isNotEmpty) {
            sess.typingTimers.remove(senderName)?.cancel();
            sess.typingUsers.remove(senderName);
          }
          if (!sess.messages.any((m) => m.id == msg.id)) {
            sess.messages.add(msg);
            sess.lastActivity = DateTime.now();
            _trimMessages(sess);
            final notViewing = activeChatRoomId != msg.roomId || !isAppForeground;
            if (activeChatRoomId != msg.roomId) sess.unread++;
            notifyListeners();
            if (msg.userId != me?.id) {
              if (Fx.isMyWin(msg.content, me?.username)) {
                Fx.play('win');
              } else if (sess.room.isDm && !notViewing) {
                Fx.play('message');
              }
            }

            // Notify on incoming DMs when user is in another tab/room or app is backgrounded
            if (sess.room.isDm && !msg.isSystem && msg.userId != me?.id && notViewing) {
              final senderName = (msg.author?.username.isNotEmpty == true) ? msg.author!.username : sess.room.name;
              // Open app -> banner only (below); background -> a single OS notification.
              if (!isAppForeground && _claimDmOsNotice(msg.roomId)) {
                NotificationService.instance.showDirectMessage(
                  roomId: msg.roomId,
                  senderId: msg.userId ?? sess.room.peerId ?? 0,
                  senderName: senderName,
                  text: stickerText(msg.content),
                );
              }
              if (activeChatRoomId != msg.roomId) {
                _announceDm(msg.userId ?? sess.room.peerId ?? 0, senderName, msg);
              }
            }
          }
        }
      }
    });

    socket.on('message:reactions', (data) {
      if (data is Map) {
        final map = Map<String, dynamic>.from(data);
        final rid = map['roomId'] is num ? (map['roomId'] as num).toInt() : 0;
        final mid = map['id'] is num ? (map['id'] as num).toInt() : 0;
        final sess = openChats[rid];
        if (sess != null && mid != 0) {
          final idx = sess.messages.indexWhere((m) => m.id == mid);
          if (idx >= 0) {
            final reacts = <Map<String, dynamic>>[];
            if (map['reactions'] is List) {
              for (final r in map['reactions'] as List) {
                if (r is Map) reacts.add(Map<String, dynamic>.from(r));
              }
            }
            sess.messages[idx] = sess.messages[idx].copyWith(reactions: reacts);
            notifyListeners();
          }
        }
      }
    });

    socket.on('message:deleted', (data) {
      if (data is Map && data['roomId'] is num && data['id'] is num) {
        final sess = openChats[(data['roomId'] as num).toInt()];
        final mid = (data['id'] as num).toInt();
        if (sess != null) {
          final idx = sess.messages.indexWhere((m) => m.id == mid);
          if (idx >= 0) {
            sess.messages[idx] = sess.messages[idx].copyWith(isDeleted: true, content: '');
            notifyListeners();
          }
        }
      }
    });

    socket.on('typing', (data) {
      if (data is Map && data['roomId'] is num) {
        final sess = openChats[(data['roomId'] as num).toInt()];
        final uname = (data['username'] ?? '').toString();
        if (sess != null && sess.room.isDm && uname.isNotEmpty && uname != me?.username) {
          sess.typingTimers.remove(uname)?.cancel();
          if (data['isTyping'] == true) {
            sess.typingUsers.add(uname);
            sess.typingTimers[uname] = Timer(const Duration(seconds: 4), () {
              sess.typingUsers.remove(uname);
              sess.typingTimers.remove(uname);
              notifyListeners();
            });
          } else {
            sess.typingUsers.remove(uname);
          }
          notifyListeners();
        }
      }
    });

    socket.on('room:game', (data) {
      if (data is Map && data['roomId'] is num) {
        final sess = openChats[(data['roomId'] as num).toInt()];
        if (sess != null) {
          final before = sess.gameState;
          sess.gameState =
              data['game'] is Map ? _stampGame(data['game'] as Map) : null;
          _gameSound(sess.room.id, before, sess.gameState);
          if (sess.gameState == null) sess.teenPattiHand = null;
          notifyListeners();
        }
      }
    });

    // Server-authoritative 1s realtime clock & phase sync across all platforms.
    socket.on('room:game:tick', (data) {
      if (data is Map && data['roomId'] is num) {
        final rid = (data['roomId'] as num).toInt();
        final sess = openChats[rid];
        if (sess == null) return;
        final cur = sess.gameState;
        if (cur == null ||
            cur['type'] != data['type'] ||
            cur['round'] != data['round'] ||
            cur['state'] != data['state']) {
          _socket?.emit('room:game:sync', {'roomId': rid});
          return;
        }
        final secs = data['remainingMs'] is num ? ((data['remainingMs'] as num) / 1000).ceil() : 0;
        if (secs > 0 && secs <= 3 && (data['state'] == 'betting' || data['state'] == 'joining') &&
            activeChatRoomId == rid && isAppForeground) {
          Fx.play('tick');
        }
        if (data['remainingMs'] is num) {
          final now = DateTime.now().millisecondsSinceEpoch;
          final incomingRem = (data['remainingMs'] as num).toInt();
          final curRec = (cur['_receivedAt'] is num) ? (cur['_receivedAt'] as num).toInt() : now;
          final curRem = (cur['remainingMs'] is num) ? (cur['remainingMs'] as num).toInt() : incomingRem;
          final projectedEndsAt = curRec + curRem;
          final incomingEndsAt = now + incomingRem;
          // Only re-anchor & rebuild if local clock drifted > 750ms (prevents 1s jitter & rebuild thrash)
          if ((incomingEndsAt - projectedEndsAt).abs() > 750) {
            sess.gameState = {
              ...cur,
              'remainingMs': incomingRem,
              'serverNow': data['serverNow'],
              if (data['phaseDurationMs'] != null) 'phaseDurationMs': data['phaseDurationMs'],
              '_receivedAt': now,
            };
            notifyListeners();
          }
        }
      }
    });

    void handleTpHand(dynamic data) {
      if (data is Map && data['roomId'] is num) {
        final sess = openChats[(data['roomId'] as num).toInt()];
        if (sess != null) {
          sess.teenPattiHand = Map<String, dynamic>.from(data);
          notifyListeners();
        }
      }
    }
    socket.on('room:game:hand', handleTpHand);
    socket.on('teenpatti:hand', handleTpHand);

    socket.on('room:idle', (data) {
      if (data is! Map) return;
      _markIdle(int.tryParse('${data['roomId']}'), (data['minutes'] as num?)?.toInt() ?? 45);
    });
    socket.on('room:kicked', (data) {
      if (data is Map && data['roomId'] is num) {
        closeRoom((data['roomId'] as num).toInt());
      }
      showToast('You were removed from the room — you can rejoin after the cooldown', isError: true);
    });

    socket.on('room:muted', (d) {
      final m = d is Map && d['minutes'] != null ? ' for ${d['minutes']} min' : '';
      showToast('You have been silenced$m. You can read but not send messages.', isError: true);
    });
    socket.on('room:unmuted', (_) => showToast('You can chat again'));

    socket.on('banned', (data) {
      final reason = (data is Map ? data['reason'] : '') ?? '';
      showToast('Account banned. $reason', isError: true);
      logout();
    });

    socket.on('buzz:new', (data) {
      if (data is Map) {
        final item = MigBuzzItem.fromJson(Map<String, dynamic>.from(data));
        if (!buzzItems.any((b) => b.id == item.id)) {
          buzzItems.insert(0, item);
          if (buzzItems.length > 80) buzzItems.removeLast();
          notifyListeners();
        }
      }
    });

    socket.on('buzz:delete', (data) {
      if (data is Map && data['id'] is num) {
        final id = (data['id'] as num).toInt();
        if (buzzItems.any((b) => b.id == id)) {
          buzzItems = buzzItems.where((b) => b.id != id).toList();
          notifyListeners();
        }
      }
    });

    socket.on('buzz:like', (data) {
      if (data is Map && data['id'] is num) {
        final id = (data['id'] as num).toInt();
        final likes = (data['likes'] is num) ? (data['likes'] as num).toInt() : 0;
        buzzItems = buzzItems.map((b) => b.id == id ? b.copyWith(likes: likes) : b).toList();
        notifyListeners();
      }
    });

    _socket = socket;
  }

  void _trimMessages(OpenChatSession sess) {
    if (sess.messages.length > (sess.holdHistory ? 600 : 250)) {
      sess.messages.removeRange(0, sess.messages.length - 250);
    }
  }

  void _disconnectSocket() {
    _keepAliveTimer?.cancel();
    _keepAliveTimer = null;
    _syncTimer?.cancel();
    _syncTimer = null;
    _socket?.dispose();
    _socket = null;
    duel.value = null;
  }

  @override
  void dispose() {
    _friendsDebounce?.cancel();
    _disconnectSocket();
    _toastController.close();
    _liveAlertController.close();
    _navEventController.close();
    super.dispose();
  }
}
