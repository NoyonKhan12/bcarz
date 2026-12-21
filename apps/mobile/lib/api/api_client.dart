import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:dio_cookie_manager/dio_cookie_manager.dart';
import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import '../config/app_config.dart';

/// Error carrying the backend's machine code. The NestJS error shape is
/// `{"message":"<CODE>","error":"...","statusCode":n}` and the web client
/// reads `message` as the code — this mirrors auth-client.ts.
class ApiError implements Exception {
  ApiError(this.status, this.code);
  final int status;

  /// Machine-readable code, e.g. `QUOTE_EXPIRED`. A 401 is normalized to
  /// `SIGN_IN_REQUIRED` like the web client's errorCode() helper.
  final String code;

  @override
  String toString() => 'ApiError($status, $code)';
}

/// Dio-based client with browser-managed sessions on web and a persistent
/// cookie jar and explicit Origin header on native platforms.
class ApiClient {
  ApiClient._(this._dio, this.config);

  final Dio _dio;
  final AppConfig config;

  static Future<ApiClient> create(AppConfig config) async {
    final baseUrl = config.baseUrl;
    final dio = Dio(BaseOptions(
      baseUrl: baseUrl.endsWith('/') ? baseUrl : '$baseUrl/',
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 10),
      headers: {
        if (!kIsWeb) 'Origin': config.origin,
        'Accept': 'application/json',
      },
    ));
    if (!kIsWeb) {
      final directory = await getApplicationDocumentsDirectory();
      final jar = PersistCookieJar(
        storage: FileStorage('${directory.path}/.cookies/'),
      );
      dio.interceptors.add(CookieManager(jar));
    }
    return ApiClient._(dio, config);
  }

  /// GET returning the decoded JSON body.
  Future<dynamic> get(String path, {Map<String, dynamic>? query}) async {
    try {
      final response = await _dio.get<Object>(path, queryParameters: query);
      return response.data;
    } on DioException catch (error) {
      throw _translate(error);
    }
  }

  /// POST with an optional JSON body (encoded when not null).
  Future<dynamic> post(String path, {Object? body}) async {
    try {
      final response = await _dio.post<Object>(
        path,
        data: body ?? {},
        options: body == null
            ? null
            : Options(contentType: Headers.jsonContentType),
      );
      return response.data;
    } on DioException catch (error) {
      throw _translate(error);
    }
  }

  Future<dynamic> patch(String path, Object body) async {
    try {
      final response = await _dio.patch<Object>(
        path,
        data: body,
        options: Options(contentType: Headers.jsonContentType),
      );
      return response.data;
    } on DioException catch (error) {
      throw _translate(error);
    }
  }

  Future<dynamic> delete(String path) async {
    try {
      final response = await _dio.delete<Object>(path);
      return response.data;
    } on DioException catch (error) {
      throw _translate(error);
    }
  }

  ApiError _translate(DioException error) {
    final response = error.response;
    if (response != null) {
      final data = response.data;
      if (data is Map && data['message'] is String) {
        return ApiError(response.statusCode ?? 500, data['message'] as String);
      }
      if (response.statusCode == 401) return ApiError(401, 'SIGN_IN_REQUIRED');
      return ApiError(response.statusCode ?? 500, 'REQUEST_FAILED');
    }
    if (error.type == DioExceptionType.connectionTimeout ||
        error.type == DioExceptionType.receiveTimeout ||
        error.type == DioExceptionType.sendTimeout ||
        error.type == DioExceptionType.connectionError) {
      return ApiError(0, 'REQUEST_FAILED');
    }
    return ApiError(0, 'REQUEST_FAILED');
  }
}

/// Normalizes a 401 to `SIGN_IN_REQUIRED` exactly like the web client.
String errorCode(Object failure) {
  if (failure is ApiError) {
    return failure.status == 401 ? 'SIGN_IN_REQUIRED' : failure.code;
  }
  return 'REQUEST_FAILED';
}
