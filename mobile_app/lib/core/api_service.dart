import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

class ApiException implements Exception {
  final String message;
  final int statusCode;
  final String? code;
  ApiException(this.message, [this.statusCode = 0, this.code]);
  @override
  String toString() => message;
}

class ApiService {
  static const String defaultBaseUrl = 'https://mik33.s3vya.tech';
  static const _tokenKey = 'mig33_jwt_token';
  static const _serverKey = 'mig33_server_url';

  final FlutterSecureStorage _storage = const FlutterSecureStorage();
  final http.Client _client = http.Client();

  String _baseUrl = defaultBaseUrl;
  String? _token;
  void Function(String reason)? onSessionReplaced;

  String get baseUrl => _baseUrl;
  String? get token => _token;

  Future<void> init() async {
    _token = await _storage.read(key: _tokenKey);
    final saved = await _storage.read(key: _serverKey);
    if (saved != null && saved.startsWith('http')) {
      _baseUrl = saved.replaceAll(RegExp(r'/$'), '');
    }
  }

  Future<void> setBaseUrl(String url) async {
    final clean = url.trim().replaceAll(RegExp(r'/$'), '');
    if (clean.startsWith('http://') || clean.startsWith('https://')) {
      _baseUrl = clean;
      await _storage.write(key: _serverKey, value: clean);
    }
  }

  Future<void> setToken(String? token) async {
    _token = token;
    if (token == null || token.isEmpty) {
      await _storage.delete(key: _tokenKey);
    } else {
      await _storage.write(key: _tokenKey, value: token);
    }
  }

  Map<String, String> _headers() {
    final h = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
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
      if (res.statusCode == 401 && errCode == 'SESSION_REPLACED') {
        onSessionReplaced?.call(errMsg);
      }
      throw ApiException(errMsg, res.statusCode, errCode);
    }
    return data;
  }

  Future<Map<String, dynamic>> get(String path) => _request('GET', path);
  Future<Map<String, dynamic>> post(String path, [Map<String, dynamic>? body]) =>
      _request('POST', path, body: body);
  Future<Map<String, dynamic>> patch(String path, [Map<String, dynamic>? body]) =>
      _request('PATCH', path, body: body);
  Future<Map<String, dynamic>> delete(String path) => _request('DELETE', path);
}
