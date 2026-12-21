import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/api_client.dart';
import '../models/models.dart';
import 'api_provider.dart';
import 'booking_form_provider.dart';
import 'draft_provider.dart';

/// The app checks for a verified session and a completed profile before entry.
class SessionState {
  const SessionState.unknown()
    : status = SessionStatus.unknown,
      session = null,
      error = null;
  const SessionState.signedOut()
    : status = SessionStatus.signedOut,
      session = null,
      error = null;
  const SessionState.signedIn(CustomerSession customer)
    : status = SessionStatus.signedIn,
      session = customer,
      error = null;
  const SessionState.failed(this.error)
    : status = SessionStatus.failed,
      session = null;

  final SessionStatus status;
  final CustomerSession? session;
  final String? error;

  bool get isSignedIn => status == SessionStatus.signedIn;
  bool get needsProfile =>
      isSignedIn &&
      (session!.profileRequired || (session!.fullName?.trim().isEmpty ?? true));
}

enum SessionStatus { unknown, signedOut, signedIn, failed }

class SessionController extends Notifier<SessionState> {
  int _probeGeneration = 0;

  @override
  SessionState build() {
    _probe(ref.watch(apiClientProvider.future));
    return const SessionState.unknown();
  }

  Future<void> _probe(Future<ApiClient> pendingClient) async {
    final generation = ++_probeGeneration;
    SessionState next;
    try {
      final client = await pendingClient;
      final json = await client.get('auth/session') as Map<String, dynamic>;
      final customer = CustomerSession.fromJson(json);
      next = customer.verified
          ? SessionState.signedIn(customer)
          : const SessionState.signedOut();
    } on ApiError catch (error) {
      next = error.status == 401
          ? const SessionState.signedOut()
          : SessionState.failed(error.code);
    } catch (_) {
      next = const SessionState.failed('REQUEST_FAILED');
    }
    if (ref.mounted && generation == _probeGeneration) state = next;
  }

  /// Signs out locally and on the server; clears the booking draft like the
  /// web does on logout.
  Future<void> signOut() async {
    _probeGeneration++;
    try {
      final client = await ref.read(apiClientProvider.future);
      await client.post('auth/logout');
    } catch (_) {
      // Server-side logout is best-effort; local state clears regardless.
    }
    await ref.read(draftProvider.notifier).clear();
    ref.invalidate(bookingFormProvider);
    handleUnauthorized();
  }

  /// Flips to signed-out when a 401 arrives from any request.
  void handleUnauthorized() {
    _probeGeneration++;
    if (state.status != SessionStatus.signedOut) {
      state = const SessionState.signedOut();
    }
  }

  /// Re-probe (pull-to-refresh on account pages).
  Future<void> refresh() => _probe(ref.read(apiClientProvider.future));
}

final sessionProvider = NotifierProvider<SessionController, SessionState>(
  SessionController.new,
);
