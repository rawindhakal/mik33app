import 'dart:convert';
import 'dart:math';
import 'dart:io';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

class ApiException implements Exception {
  final String message;
  final int statusCode;
  final String? code;
  final int retryAfter;
  ApiException(this.message, [this.statusCode = 0, this.code, this.retryAfter = 0]);
  @override
  String toString() => message;
}

class ApiService {
  static const String defaultBaseUrl = 'https://mig33app.com';
  static const _tokenKey = 'mig33_jwt_token';
  static const _serverKey = 'mig33_server_url';
  static const _refreshKey = 'mig33_refresh_token';
  static const _persistKey = 'mig33_persist';
  static const _deviceKey = 'mig33_device';
  String _device = '';
  /// Called when the server says it is under maintenance.
  void Function(String message)? onMaintenance;

  final FlutterSecureStorage _storage = const FlutterSecureStorage();
  final http.Client _client = http.Client();

  /// The server in use, for widgets that only have a picture address to build.
  static String currentBaseUrl = defaultBaseUrl;
  String get _baseUrl => currentBaseUrl;
  set _baseUrl(String v) => currentBaseUrl = v;
  String? _token;
  String? _refresh; // remember-me token (auto-login)
  Future<bool>? _refreshing;
  void Function(Map<String, dynamic> session)? onSessionRefreshed;
  void Function(String reason)? onSessionReplaced;
  void Function()? onEmailUnverified;

  String get baseUrl => _baseUrl;
  String? get token => _token;

  Future<void> init() async {
    // A random id for this install, so a ban can't be dodged by just making another account.
    _device = await _storage.read(key: _deviceKey) ?? '';
    if (_device.isEmpty) {
      final random = Random.secure();
      _device = 'and-${List.generate(16, (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0')).join()}';
      await _storage.write(key: _deviceKey, value: _device);
    }
    _token = await _storage.read(key: _tokenKey);
    _refresh = await _storage.read(key: _refreshKey);
    // Signed in without "Remember me": the session ends when the app is restarted.
    if (await _storage.read(key: _persistKey) == '0') {
      _token = null;
      await _storage.delete(key: _tokenKey);
    }
    final saved = await _storage.read(key: _serverKey);
    if (saved != null && saved.startsWith('http')) {
      _baseUrl = saved.replaceAll(RegExp(r'/$'), '');
      // The app moved to mig33app.com: anyone still pointing at the old address is switched over.
      if (_baseUrl.contains('mik33.s3vya.tech')) {
        _baseUrl = defaultBaseUrl;
        await _storage.write(key: _serverKey, value: defaultBaseUrl);
      }
    }
  }

  Future<void> setBaseUrl(String url) async {
    final clean = url.trim().replaceAll(RegExp(r'/$'), '');
    if (clean.startsWith('http://') || clean.startsWith('https://')) {
      _baseUrl = clean;
      await _storage.write(key: _serverKey, value: clean);
    }
  }

  bool get hasRefresh => _refresh != null && _refresh!.isNotEmpty;

  /// Store a session from login/register/verify/refresh. [remember] mirrors the "Remember me" switch.
  Future<void> saveSession(Map<String, dynamic> res, {required bool remember}) async {
    await setToken((res['token'] ?? '').toString(), keepRefresh: true);
    final r = res['remember'];
    if (remember && r is Map && r['token'] != null) {
      _refresh = r['token'].toString();
      await _storage.write(key: _refreshKey, value: _refresh);
      await _storage.write(key: _persistKey, value: '1');
    } else if (!remember) {
      _refresh = null;
      await _storage.delete(key: _refreshKey);
      await _storage.write(key: _persistKey, value: '0');
    }
  }

  /// Trade the remember-me token for a fresh session. Returns false if it cannot.
  Future<bool> refreshSession() {
    if (!hasRefresh) return Future.value(false);
    return _refreshing ??= _doRefresh().whenComplete(() => _refreshing = null);
  }

  Future<bool> _doRefresh() async {
    try {
      final res = await _client
          .post(Uri.parse('$_baseUrl/api/auth/refresh'),
              headers: {'Content-Type': 'application/json'}, body: jsonEncode({'refreshToken': _refresh}))
          .timeout(const Duration(seconds: 15));
      final data = res.body.isNotEmpty ? jsonDecode(res.body) as Map<String, dynamic> : <String, dynamic>{};
      if (res.statusCode == 200 && data['token'] != null) {
        await saveSession(data, remember: true);
        onSessionRefreshed?.call(data);
        return true;
      }
      if (res.statusCode == 401) {
        await setToken(null);
        if (data['code'] == 'SESSION_REPLACED') onSessionReplaced?.call((data['error'] ?? '').toString());
      }
    } catch (_) {}
    return false;
  }

  Future<void> setToken(String? token, {bool keepRefresh = false}) async {
    _token = token;
    if (token == null || token.isEmpty) {
      if (!keepRefresh) {
        _refresh = null;
        await _storage.delete(key: _refreshKey);
      }
      await _storage.delete(key: _tokenKey);
    } else {
      await _storage.write(key: _tokenKey, value: token);
    }
  }

  Map<String, String> _headers() {
    final h = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      if (_device.isNotEmpty) 'X-Device-Id': _device,
    };
    if (_token != null && _token!.isNotEmpty) {
      h['Authorization'] = 'Bearer $_token';
    }
    return h;
  }

  Future<Map<String, dynamic>> _request(
    String method,
    String path, {
    Map<String, dynamic>? body,
    bool retried = false,
  }) async {
    final uri = Uri.parse('$_baseUrl/api$path');
    late http.Response res;
    try {
      switch (method) {
        case 'GET':
          res = await _client.get(uri, headers: _headers()).timeout(const Duration(seconds: 15));
          break;
        case 'POST':
          res = await _client
              .post(uri, headers: _headers(), body: body != null ? jsonEncode(body) : null)
              .timeout(const Duration(seconds: 15));
          break;
        case 'PUT':
          res = await _client
              .put(uri, headers: _headers(), body: body != null ? jsonEncode(body) : null)
              .timeout(const Duration(seconds: 15));
          break;
        case 'PATCH':
          res = await _client
              .patch(uri, headers: _headers(), body: body != null ? jsonEncode(body) : null)
              .timeout(const Duration(seconds: 15));
          break;
        case 'DELETE':
          res = await _client.delete(uri, headers: _headers()).timeout(const Duration(seconds: 15));
          break;
        default:
          throw ApiException('Unsupported HTTP method: $method');
      }
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException('Network error. Check your internet connection.');
    }

    Map<String, dynamic> data = {};
    if (res.body.isNotEmpty) {
      try {
        final decoded = jsonDecode(res.body);
        if (decoded is Map<String, dynamic>) data = decoded;
      } catch (_) {}
    }

    if (res.statusCode >= 400) {
      final errMsg = (data['error'] ?? 'Request failed (${res.statusCode})').toString();
      final errCode = data['code']?.toString();
      if (errCode == 'MAINTENANCE') onMaintenance?.call(errMsg);
      if (res.statusCode == 401 && errCode == 'SESSION_REPLACED') {
        onSessionReplaced?.call(errMsg);
      } else if (res.statusCode == 403 && errCode == 'EMAIL_UNVERIFIED') {
        onEmailUnverified?.call();
      } else if (res.statusCode == 401 && !retried && !path.startsWith('/auth/') && hasRefresh) {
        if (await refreshSession()) return _request(method, path, body: body, retried: true); // silent auto-login
      }
      throw ApiException(errMsg, res.statusCode, errCode, (data['retryAfter'] as num?)?.toInt() ?? 0);
    }
    return data;
  }

  /// POST that reports upload progress (0-100) as the body goes out, for photo uploads.
  Future<Map<String, dynamic>> postWithProgress(String path, Map<String, dynamic> body, void Function(int pct) onProgress) async {
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 20);
    try {
      final req = await client.postUrl(Uri.parse('$_baseUrl/api$path'));
      req.headers.set('Content-Type', 'application/json');
      req.headers.set('Accept', 'application/json');
      if (_token != null && _token!.isNotEmpty) req.headers.set('Authorization', 'Bearer $_token');
      final bytes = utf8.encode(jsonEncode(body));
      req.contentLength = bytes.length;
      const chunk = 16 * 1024;
      for (var i = 0; i < bytes.length; i += chunk) {
        final end = i + chunk > bytes.length ? bytes.length : i + chunk;
        req.add(bytes.sublist(i, end));
        await req.flush();
        onProgress((end * 99 ~/ bytes.length).clamp(0, 99));
      }
      final res = await req.close().timeout(const Duration(seconds: 60));
      final text = await res.transform(utf8.decoder).join();
      Map<String, dynamic> data = {};
      try {
        data = text.isNotEmpty ? jsonDecode(text) as Map<String, dynamic> : {};
      } catch (_) {}
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw ApiException((data['error'] ?? 'Upload failed (${res.statusCode})').toString(), res.statusCode, data['code']?.toString());
      }
      onProgress(100);
      return data;
    } on SocketException {
      throw ApiException('Network error while uploading');
    } finally {
      client.close(force: true);
    }
  }

  Future<Map<String, dynamic>> get(String path) => _request('GET', path);
  Future<Map<String, dynamic>> post(String path, [Map<String, dynamic>? body]) =>
      _request('POST', path, body: body);
  Future<Map<String, dynamic>> put(String path, [Map<String, dynamic>? body]) =>
      _request('PUT', path, body: body);
  Future<Map<String, dynamic>> patch(String path, [Map<String, dynamic>? body]) =>
      _request('PATCH', path, body: body);
  Future<Map<String, dynamic>> delete(String path) => _request('DELETE', path);
}
