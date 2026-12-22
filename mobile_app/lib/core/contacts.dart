import 'package:flutter/services.dart';

/// The phone book, through MainActivity. Name and number only.
class PhoneBook {
  static const _channel = MethodChannel('mig33/contacts');

  static Future<bool> granted() async => await _flag('granted');

  /// Shows Android's permission dialog when it still can.
  static Future<bool> ask() async => await _flag('ask');

  static Future<bool> _flag(String method) async {
    try {
      return await _channel.invokeMethod<bool>(method) ?? false;
    } catch (_) {
      return false; // no phone book on this platform
    }
  }

  /// number -> name
  static Future<Map<String, String>> read() async {
    final rows = await _channel.invokeListMethod<Map<Object?, Object?>>('read') ?? [];
    return {for (final r in rows) (r['number'] ?? '').toString(): (r['name'] ?? '').toString()};
  }
}
