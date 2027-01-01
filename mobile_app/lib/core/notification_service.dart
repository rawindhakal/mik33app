import 'fx.dart';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'models.dart';

/// Native Android / iOS local notification engine for mig33.
/// Delivers real OS status-bar & heads-up notifications with sound, vibration,
/// notification channels, and tap-to-open payload routing for every alert type.
class NotificationService {
  static final NotificationService instance = NotificationService._();
  NotificationService._();

  final FlutterLocalNotificationsPlugin _plugin = FlutterLocalNotificationsPlugin();
  bool _initialized = false;
  int _seq = 1000;
  void Function(Map<String, dynamic> payload)? onTap;

  static const _messagesChannel = AndroidNotificationChannel(
    'mig33_messages',
    'Direct Messages & Mentions',
    description: 'Private messages, @mentions, and chatroom replies',
    importance: Importance.high,
    playSound: true,
    enableVibration: true,
    showBadge: true,
  );

  static const _socialChannel = AndroidNotificationChannel(
    'mig33_social',
    'Social, Gifts & Coins',
    description: 'New followers, gifts, coins, likes, and profile visits',
    importance: Importance.high,
    playSound: true,
    enableVibration: true,
    showBadge: true,
  );

  // Channel used by server push (FCM) notifications that arrive while the app is closed.
  static const _pushChannel = AndroidNotificationChannel(
    'mig33_push',
    'Push notifications',
    description: 'Messages, gifts and alerts delivered while mig33 is closed',
    importance: Importance.high,
    playSound: true,
    enableVibration: true,
    showBadge: true,
  );

  static const _announcementsChannel = AndroidNotificationChannel(
    'mig33_announcements',
    'Announcements & System',
    description: 'Official mig33 announcements, achievements, and system notices',
    importance: Importance.high,
    playSound: true,
    enableVibration: true,
    showBadge: true,
  );

  Future<void> init({void Function(Map<String, dynamic> payload)? onNotificationTap}) async {
    onTap = onNotificationTap;
    if (_initialized || kIsWeb) return;
    try {
      const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
      const darwinInit = DarwinInitializationSettings(
        requestAlertPermission: true,
        requestBadgePermission: true,
        requestSoundPermission: true,
      );
      const settings = InitializationSettings(android: androidInit, iOS: darwinInit);

      await _plugin.initialize(
        settings: settings,
        onDidReceiveNotificationResponse: (resp) {
          final raw = resp.payload;
          if (raw == null || raw.isEmpty) return;
          try {
            final parsed = jsonDecode(raw);
            if (parsed is Map) {
              onTap?.call(Map<String, dynamic>.from(parsed));
            }
          } catch (_) {}
        },
      );

      final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
      if (android != null) {
        await android.createNotificationChannel(_messagesChannel);
        await android.createNotificationChannel(_socialChannel);
        await android.createNotificationChannel(_announcementsChannel);
        await android.createNotificationChannel(_pushChannel);
      }
      _initialized = true;
    } catch (e) {
      debugPrint('[mig33] NotificationService init error: $e');
    }
  }

  static const _backgroundChannel = AndroidNotificationChannel(
    'mig33_background',
    'Background connection',
    description: 'Keeps mig33 connected so messages arrive while the app is minimized',
    importance: Importance.low,
    playSound: false,
    enableVibration: false,
    showBadge: false,
  );

  /// Keeps the app process (and its live connection) alive while minimized, so
  /// messages and alerts still produce notifications. Shows one quiet,
  /// ongoing notification, as every always-connected chat app has to.
  Future<void> startBackgroundConnection() async {
    if (kIsWeb) return;
    try {
      await init(onNotificationTap: onTap);
      final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
      if (android == null) return;
      await android.createNotificationChannel(_backgroundChannel);
      await android.startForegroundService(
        id: 9001,
        title: 'mig33 is connected',
        body: 'You will get messages and alerts while the app is minimized.',
        notificationDetails: const AndroidNotificationDetails(
          'mig33_background',
          'Background connection',
          channelDescription: 'Keeps mig33 connected so messages arrive while the app is minimized',
          importance: Importance.low,
          priority: Priority.low,
          playSound: false,
          enableVibration: false,
          ongoing: true,
          showWhen: false,
          icon: '@mipmap/ic_launcher',
        ),
        startType: AndroidServiceStartType.startSticky,
        foregroundServiceTypes: {AndroidServiceForegroundType.foregroundServiceTypeRemoteMessaging},
      );
    } catch (e) {
      debugPrint('[mig33] background connection start error: $e');
    }
  }

  Future<void> stopBackgroundConnection() async {
    if (kIsWeb) return;
    try {
      final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
      await android?.stopForegroundService();
    } catch (_) {}
  }

  Future<bool> requestPermission() async {
    if (kIsWeb) return false;
    try {
      await init(onNotificationTap: onTap);
      final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
      if (android != null) {
        final granted = await android.requestNotificationsPermission();
        return granted ?? true;
      }
      final ios = _plugin.resolvePlatformSpecificImplementation<IOSFlutterLocalNotificationsPlugin>();
      if (ios != null) {
        final granted = await ios.requestPermissions(alert: true, badge: true, sound: true);
        return granted ?? true;
      }
    } catch (_) {}
    return true;
  }

  Future<bool> areNotificationsEnabled() async {
    if (kIsWeb) return false;
    try {
      final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
      if (android != null) {
        return (await android.areNotificationsEnabled()) ?? true;
      }
    } catch (_) {}
    return true;
  }

  String _titleForAlert(MigAlert alert) {
    final fromName = (alert.body['fromName'] ?? alert.body['username'] ?? '').toString();
    switch (alert.type) {
      case 'dm':
        return fromName.isNotEmpty ? 'Direct Message from @$fromName' : 'New Direct Message';
      case 'mention':
        final room = (alert.body['roomName'] ?? '').toString();
        return room.isNotEmpty ? 'Mentioned in #$room' : 'New Mention on mig33';
      case 'gift':
        return fromName.isNotEmpty ? 'Gift from @$fromName' : 'Gift Received!';
      case 'credit':
        return 'Coins Received!';
      case 'follow':
        return fromName.isNotEmpty ? '➕ @$fromName follows you' : 'New follower';
      case 'friend_request':
        return fromName.isNotEmpty ? '➕ @$fromName follows you' : 'New follower';
      case 'friend_accept':
        return fromName.isNotEmpty ? '🤝 You and @$fromName are friends' : 'You are friends now';
      case 'footprint':
        return fromName.isNotEmpty ? '👁 @$fromName visited your profile' : 'New Profile Visit';
      case 'live_started':
        return '🔴 Live now';
      case 'post_suggestion':
        return '✨ New for you';
      case 'buzz_like':
        return 'New Like on mig33';
      case 'buzz_repost':
        return fromName.isNotEmpty ? '🔁 @$fromName reposted your post' : 'Your post was reposted';
      case 'level_up':
        return 'Level Up!';
      case 'achievement':
        return 'Achievement Unlocked!';
      case 'announcement':
        final t = (alert.body['title'] ?? '').toString();
        return t.isNotEmpty ? '📣 $t' : '📣 mig33 Announcement';
      default:
        return '🔔 mig33 Notification';
    }
  }

  AndroidNotificationChannel _channelForType(String type) {
    if (type == 'dm' || type == 'mention') return _messagesChannel;
    if (type == 'announcement' || type == 'system' || type == 'level_up' || type == 'achievement') {
      return _announcementsChannel;
    }
    return _socialChannel;
  }

  Future<void> showForAlert(MigAlert alert) async {
    if (kIsWeb) return;
    if (!_initialized) await init(onNotificationTap: onTap);
    final body = (alert.body['message'] ?? alert.body['text'] ?? alert.type).toString();
    final title = _titleForAlert(alert);
    final payload = <String, dynamic>{
      'type': alert.type,
      'alertId': alert.id,
      if (alert.body['roomId'] != null) 'roomId': alert.body['roomId'],
      if (alert.body['fromId'] != null) 'fromId': alert.body['fromId'],
      if (alert.body['fromName'] != null) 'fromName': alert.body['fromName'],
      if (alert.body['buzzId'] != null) 'buzzId': alert.body['buzzId'],
      if (alert.body['liveId'] != null) 'liveId': alert.body['liveId'],
    };
    await showRaw(
      id: alert.id > 0 ? (alert.id % 1000000) : (++_seq),
      title: title,
      body: body,
      channel: _channelForType(alert.type),
      payload: payload,
    );
  }

  Future<void> showDirectMessage({
    required int roomId,
    required int senderId,
    required String senderName,
    required String text,
  }) async {
    if (kIsWeb) return;
    if (!_initialized) await init(onNotificationTap: onTap);
    await showRaw(
      id: 700000 + (roomId % 50000),
      title: '✉️ @$senderName',
      body: text,
      channel: _messagesChannel,
      payload: {
        'type': 'dm',
        'roomId': roomId,
        'fromId': senderId,
        'fromName': senderName,
      },
    );
  }

  Future<void> showTestNotification() async {
    if (kIsWeb) return;
    if (!_initialized) await init(onNotificationTap: onTap);
    await requestPermission();
    await showRaw(
      id: ++_seq,
      title: '🔔 mig33 Notifications Active!',
      body: 'You will receive real-time alerts for DMs, @mentions, gifts, coins, and announcements.',
      channel: _announcementsChannel,
      payload: {'type': 'notifications'},
    );
  }

  Future<void> showRaw({
    required int id,
    required String title,
    required String body,
    required AndroidNotificationChannel channel,
    Map<String, dynamic>? payload,
  }) async {
    try {
      // Android fixes a channel's sound when it is created, so each setting gets its own channel.
      final sound = Fx.notifySound;
      final buzz = Fx.vibration;
      final details = NotificationDetails(
        android: AndroidNotificationDetails(
          '${channel.id}_v2_${sound ? 's' : 'q'}${buzz ? 'v' : 'n'}',
          channel.name,
          channelDescription: channel.description,
          importance: Importance.high,
          priority: Priority.high,
          icon: '@mipmap/ic_launcher',
          color: const Color(0xFF009CE6),
          playSound: sound,
          sound: sound ? const RawResourceAndroidNotificationSound('mig_notify') : null,
          enableVibration: buzz,
          styleInformation: BigTextStyleInformation(body),
        ),
        iOS: const DarwinNotificationDetails(
          presentAlert: true,
          presentBadge: true,
          presentSound: true,
        ),
      );
      await _plugin.show(
        id: id,
        title: title,
        body: body,
        notificationDetails: details,
        payload: payload != null ? jsonEncode(payload) : null,
      );
    } catch (e) {
      debugPrint('[mig33] showRaw notification error: $e');
    }
  }
}
