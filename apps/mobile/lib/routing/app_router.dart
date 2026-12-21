import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/account/account_screen.dart';
import '../features/booking_detail/booking_detail_screen.dart';
import '../features/bookings/bookings_screen.dart';
import '../features/complete_profile/complete_profile_screen.dart';
import '../features/home/booking_screen.dart';
import '../features/home/home_shell.dart';
import '../features/info/info_screen.dart';
import '../features/payment_status/payment_status_screen.dart';
import '../features/profile/profile_screen.dart';
import '../features/sign_in/sign_in_screen.dart';
import '../features/support/inquiry_screen.dart';
import '../state/session_provider.dart';

const _signIn = '/sign-in';
const _completeProfile = '/complete-profile';

final routerProvider = Provider<GoRouter>((ref) {
  final rootNavigatorKey = GlobalKey<NavigatorState>();
  final session = ValueNotifier(ref.read(sessionProvider));
  ref.listen(sessionProvider, (_, current) => session.value = current);
  final router = GoRouter(
    navigatorKey: rootNavigatorKey,
    initialLocation: '/',
    refreshListenable: session,
    redirect: (_, state) {
      final current = session.value;
      final path = state.uri.path;
      final atGate = path == _signIn || path == _completeProfile;
      final destination = atGate
          ? _appDestination(state.uri.queryParameters['next'])
          : state.uri.toString();

      if (!current.isSignedIn) {
        return path == _signIn ? null : _gateLocation(_signIn, destination);
      }
      if (current.needsProfile) {
        return path == _completeProfile
            ? null
            : _gateLocation(_completeProfile, destination);
      }
      return atGate ? destination : null;
    },
    routes: [
      StatefulShellRoute.indexedStack(
        builder: (context, state, shell) => HomeShell(shell: shell),
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/',
                name: 'book',
                builder: (context, state) => const BookingScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/bookings',
                name: 'bookings',
                builder: (context, state) => const BookingsTabScreen(),
                routes: [
                  GoRoute(
                    path: ':id',
                    name: 'booking-detail',
                    parentNavigatorKey: rootNavigatorKey,
                    builder: (context, state) => BookingDetailScreen(
                      bookingId: state.pathParameters['id']!,
                    ),
                  ),
                ],
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/account',
                name: 'account',
                builder: (context, state) => const AccountScreen(),
                routes: [
                  GoRoute(
                    path: 'profile',
                    builder: (context, state) => const ProfileScreen(),
                  ),
                  GoRoute(
                    path: 'support',
                    builder: (context, state) =>
                        const InquiryScreen(kind: 'support'),
                  ),
                  GoRoute(
                    path: 'business',
                    builder: (context, state) =>
                        const InquiryScreen(kind: 'business'),
                  ),
                  GoRoute(
                    path: 'about',
                    builder: (context, state) =>
                        const InfoScreen(section: 'about-us'),
                  ),
                  GoRoute(
                    path: 'campaign',
                    builder: (context, state) =>
                        const InfoScreen(section: 'campaign'),
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
      GoRoute(
        path: _signIn,
        name: 'sign-in',
        parentNavigatorKey: rootNavigatorKey,
        builder: (context, state) => const SignInScreen(),
      ),
      GoRoute(
        path: _completeProfile,
        name: 'complete-profile',
        parentNavigatorKey: rootNavigatorKey,
        builder: (context, state) => const CompleteProfileScreen(),
      ),
      GoRoute(
        path: '/payment-status/:id',
        name: 'payment-status',
        parentNavigatorKey: rootNavigatorKey,
        builder: (context, state) =>
            PaymentStatusScreen(bookingId: state.pathParameters['id']!),
      ),
    ],
  );
  ref.onDispose(() {
    router.dispose();
    session.dispose();
  });
  return router;
});

String _gateLocation(String path, String next) => next == '/'
    ? path
    : Uri(path: path, queryParameters: {'next': next}).toString();

String _appDestination(String? value) {
  final uri = value == null ? null : Uri.tryParse(value);
  if (uri == null ||
      uri.hasScheme ||
      uri.hasAuthority ||
      !uri.path.startsWith('/') ||
      uri.path == _signIn ||
      uri.path == _completeProfile) {
    return '/';
  }
  return uri.toString();
}
