import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'api_service.dart';

/// Firebase Cloud Messaging: lets the server wake the phone with a notification
/// even when the app is closed. Firebase is started from options the server hands
/// out (/push/config), so no google-services.json is baked into the APK; when the
/// server has no Firebase set up this quietly does nothing.
class PushService {
  static final PushService instance = PushService._();
  PushService._();

  bool _ready = false;
  String? _token;
  bool _listening = false;

  Future<void> register(ApiService api, {void Function(Map<String, dynamic> data)? onOpen}) async {
    if (kIsWeb) return;
    try {
      final cfg = await api.get('/push/config');
      final a = cfg['android'];
      if (a is! Map) return; // not configured on the server
      if (!_ready) {
        if (Firebase.apps.isEmpty) {
          await Firebase.initializeApp(
            options: FirebaseOptions(
              apiKey: '${a['apiKey']}',
              appId: '${a['appId']}',
              projectId: '${a['projectId']}',
              messagingSenderId: '${a['messagingSenderId']}',
            ),
          );
        }
        _ready = true;
        FirebaseMessaging.instance.onTokenRefresh.listen((t) => _send(api, t));
      }
      if (!_listening && onOpen != null) {
        _listening = true;
        // Tapping a push opens what it is about, whether the app was in the background or closed.
        FirebaseMessaging.onMessageOpenedApp.listen((m) => onOpen(m.data));
        final first = await FirebaseMessaging.instance.getInitialMessage();
        if (first != null) onOpen(first.data);
      }
      await FirebaseMessaging.instance.requestPermission();
      final t = await FirebaseMessaging.instance.getToken();
      if (t != null) await _send(api, t);
    } catch (e) {
      debugPrint('[mig33] push setup skipped: $e');
    }
  }

  Future<void> _send(ApiService api, String token) async {
    _token = token;
    try {
      await api.post('/push/register', {'token': token, 'platform': 'android'});
    } catch (_) {}
  }

  /// Called on logout so this phone stops getting the old account's alerts.
  Future<void> unregister(ApiService api) async {
    final t = _token;
    _token = null;
    if (t == null) return;
    try {
      await api.post('/push/unregister', {'token': t});
    } catch (_) {}
  }
}
