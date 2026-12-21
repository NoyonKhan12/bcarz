import 'package:bcarz_app/api/api_client.dart';
import 'package:bcarz_app/features/booking_detail/booking_detail_screen.dart';
import 'package:bcarz_app/state/api_provider.dart';
import 'package:bcarz_app/theme/brand_theme.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  setUpAll(() => initializeDateFormatting());

  testWidgets(
    'A narrow trip details card keeps the route, maps and schedule readable',
    (tester) async {
      await _openDetails(tester, _DetailApi('COMPLETED'));
      expect(find.text('Round trip'), findsOneWidget);
      expect(find.text('Trip finished'), findsNothing);
      await tester.tap(find.text('Trip timeline'));
      await tester.pumpAndSettle();
      expect(find.text('Trip finished'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('Trip details').hitTestable(),
        180,
        scrollable: find.byType(Scrollable).first,
      );

      expect(find.text('House 27, Road 15, Banani, Dhaka'), findsOneWidget);
      expect(find.text('Banani'), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'Pickup on map'), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'Drop-off on map'), findsNothing);
      expect(find.text('Dhaka time'), findsOneWidget);
      expect(find.text('Dec 25, 2026, 10:30 AM'), findsOneWidget);
      expect(find.text('Dec 25, 2026, 6:30 PM'), findsOneWidget);
      expect(find.text('4 passenger seats'), findsOneWidget);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    },
  );

  testWidgets('Held bookings show the deadline and ask before cancelling', (
    tester,
  ) async {
    final api = _DetailApi('HELD');
    await _openDetails(tester, api);
    expect(find.text('Hold ends in'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Hold expires').hitTestable(),
      180,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Cancel before'), findsNothing);
    final cancelButton = find.text('Cancel booking');
    await tester.scrollUntilVisible(
      cancelButton.hitTestable(),
      160,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(cancelButton);
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsOneWidget);
    await tester.tap(find.text('Keep booking'));
    await tester.pumpAndSettle();
    expect(api.cancellations, 0);

    await tester.tap(cancelButton);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Confirm cancellation'));
    await tester.pumpAndSettle();
    expect(api.cancellations, 1);
    expect(cancelButton, findsNothing);
    expect(find.text('Refunded'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets(
    'The assignment card keeps contact and plate actions accessible',
    (tester) async {
      await _openDetails(tester, _DetailApi('CONFIRMED'));
      await tester.scrollUntilVisible(
        find.text('Driver and vehicle').hitTestable(),
        160,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Mohammad Abdul Karim'), findsOneWidget);
      expect(find.text('Dhaka Metro GA 11-1234'), findsOneWidget);
      expect(find.byTooltip('Call driver'), findsOneWidget);
      expect(find.byTooltip('Copy plate'), findsOneWidget);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    },
  );
}

Future<void> _openDetails(WidgetTester tester, _DetailApi api) async {
  tester.view.physicalSize = const Size(320, 760);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [apiClientProvider.overrideWith((_) async => api)],
      child: MaterialApp(
        theme: BrandTheme.dark(),
        home: const BookingDetailScreen(bookingId: '100'),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

class _DetailApi extends Fake implements ApiClient {
  _DetailApi(this.status);

  String status;
  int cancellations = 0;

  @override
  Future<dynamic> post(String path, {Object? body}) async {
    if (path != 'bookings/100/cancellations') {
      throw StateError('Unexpected POST $path');
    }
    cancellations++;
    status = 'CANCELLED';
    return {};
  }

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? query}) async {
    return switch (path) {
      'auth/session' => {'verified': true, 'fullName': 'Test Customer'},
      'bookings/100/assignment' =>
        status == 'CONFIRMED'
            ? {
                'driver': {
                  'name': 'Mohammad Abdul Karim',
                  'phone': '+8801712345678',
                },
                'vehicle': {
                  'model': 'Toyota Corolla Axio',
                  'plate': 'Dhaka Metro GA 11-1234',
                },
              }
            : null,
      'bookings/100' => {
        'id': '100',
        'booking_code': 'BC-100',
        'status': status,
        'service': 'return',
        'vehicle_class': 'sedan',
        'pickup_zone': 'dhaka',
        'destination_zone': 'gazipur',
        'pickup_location': {
          'address': 'House 27, Road 15, Banani, Dhaka',
          'regionName': {'en': 'Banani', 'bn': 'বনানী'},
          'pin': {'lat': 23.7937, 'lng': 90.4055},
        },
        'dropoff_location': {'address': 'National University, Gazipur'},
        'pickup_at': '2026-12-25T04:30:00Z',
        'return_at': '2026-12-25T12:30:00Z',
        'expires_at': DateTime.now()
            .toUtc()
            .add(const Duration(minutes: 10))
            .toIso8601String(),
        'cancellation_at': '2026-12-25T02:30:00Z',
        'total_paisa': '450000',
        if (status == 'CANCELLED') 'refunded_paisa': '100000',
      },
      _ => throw StateError('Unexpected GET $path'),
    };
  }
}
