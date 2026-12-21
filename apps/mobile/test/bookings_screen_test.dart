import 'package:bcarz_app/api/api_client.dart';
import 'package:bcarz_app/features/bookings/bookings_screen.dart';
import 'package:bcarz_app/state/api_provider.dart';
import 'package:bcarz_app/theme/brand_theme.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  setUpAll(() => initializeDateFormatting());

  testWidgets('Filters and booking details work on a narrow viewport', (
    tester,
  ) async {
    await _showBookings(
      tester,
      _BookingsApi([_row(100, 'CONFIRMED'), _row(101, 'CANCELLED')]),
    );

    expect(find.text('My bookings'), findsOneWidget);
    await tester.tap(find.text('Active'));
    await tester.pumpAndSettle();
    expect(find.text('BC-100'), findsOneWidget);
    expect(find.text('BC-101'), findsNothing);

    await tester.tap(find.text('Past'));
    await tester.pumpAndSettle();
    expect(find.text('BC-100'), findsNothing);
    expect(find.text('BC-101'), findsOneWidget);

    final details = find.text('View details');
    await tester.scrollUntilVisible(details.hitTestable(), 160);
    await tester.tap(details);
    await tester.pumpAndSettle();
    expect(find.text('Details for 101'), findsOneWidget);
  });

  testWidgets('Load more uses the last booking as the cursor', (tester) async {
    final api = _BookingsApi(
      List.generate(25, (index) => _row(index + 100, 'CONFIRMED')),
      older: [_row(99, 'COMPLETED')],
    );
    await _showBookings(tester, api);

    final loadMore = find.text('Load more bookings');
    await tester.scrollUntilVisible(loadMore.hitTestable(), 520);
    await tester.tap(loadMore);
    await tester.pumpAndSettle();

    expect(api.cursor, '124');
    await tester.scrollUntilVisible(find.text('BC-99').hitTestable(), 160);
    expect(find.text('BC-99'), findsOneWidget);
    expect(loadMore, findsNothing);
  });

  testWidgets('An empty list offers a booking action', (tester) async {
    await _showBookings(tester, _BookingsApi([]));
    expect(find.text('You haven’t booked a ride yet.'), findsOneWidget);
    await tester.tap(find.text('Book a ride'));
    await tester.pumpAndSettle();
    expect(find.text('Booking form'), findsOneWidget);
  });
}

Future<void> _showBookings(WidgetTester tester, ApiClient api) async {
  tester.view.physicalSize = const Size(320, 820);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final router = GoRouter(
    initialLocation: '/bookings',
    routes: [
      GoRoute(
        path: '/',
        builder: (_, _) => const Scaffold(body: Text('Booking form')),
      ),
      GoRoute(path: '/bookings', builder: (_, _) => const BookingsTabScreen()),
      GoRoute(
        path: '/bookings/:id',
        builder: (_, state) =>
            Scaffold(body: Text('Details for ${state.pathParameters['id']}')),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [apiClientProvider.overrideWith((_) async => api)],
      child: MaterialApp.router(theme: BrandTheme.dark(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
}

Map<String, dynamic> _row(int id, String status) => {
  'id': '$id',
  'booking_code': 'BC-$id',
  'status': status,
  'service': 'interdistrict',
  'vehicle_class': 'sedan',
  'pickup_zone': 'dhaka',
  'destination_zone': 'gazipur',
  'pickup_location': {'address': 'House 27, Road 15, Banani, Dhaka'},
  'dropoff_location': {'address': 'National University, Gazipur'},
  'pickup_at': '2026-12-25T04:30:00Z',
  'expires_at': '2026-12-24T08:00:00Z',
  'cancellation_at': '2026-12-25T02:30:00Z',
  'total_paisa': '450000',
};

class _BookingsApi extends Fake implements ApiClient {
  _BookingsApi(this.bookings, {this.older = const []});

  final List<Map<String, dynamic>> bookings;
  final List<Map<String, dynamic>> older;
  String? cursor;

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? query}) async {
    if (path == 'auth/session') {
      return {'verified': true, 'fullName': 'Test Customer'};
    }
    if (path == 'bookings') {
      cursor = query?['before'] as String?;
      return cursor == null ? bookings : older;
    }
    throw StateError('Unexpected GET $path');
  }
}
