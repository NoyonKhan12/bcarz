import 'package:bcarz_app/api/api_client.dart';
import 'package:bcarz_app/app.dart';
import 'package:bcarz_app/features/complete_profile/complete_profile_screen.dart';
import 'package:bcarz_app/features/home/home_shell.dart';
import 'package:bcarz_app/features/sign_in/sign_in_screen.dart';
import 'package:bcarz_app/routing/app_router.dart';
import 'package:bcarz_app/state/api_provider.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('Sign-in shows the app mark and retains each tab input', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 720);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await _launch(tester, _AuthApi());

    expect(find.bySemanticsLabel('bCarz'), findsOneWidget);
    final mobile = find.byKey(const Key('contact-mobile'));
    final email = find.byKey(const Key('contact-email'));
    await tester.enterText(mobile, '01712345678');
    await tester.tap(find.text('Email'));
    await tester.pumpAndSettle();
    expect(mobile, findsNothing);
    await tester.enterText(email, 'customer@example.com');

    await tester.tap(find.text('Mobile'));
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(mobile).controller?.text, '01712345678');
    await tester.tap(find.text('Email'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<TextField>(email).controller?.text,
      'customer@example.com',
    );
  });

  testWidgets('Sign-in and profile completion guard the app and deep links', (
    tester,
  ) async {
    final api = _AuthApi(profileRequired: true);
    final container = await _launch(tester, api);
    final router = container.read(routerProvider);
    expect(find.byType(SignInScreen), findsOneWidget);
    expect(find.byType(HomeShell), findsNothing);

    router.go('/account/about');
    await tester.pumpAndSettle();
    expect(find.byType(SignInScreen), findsOneWidget);
    await tester.enterText(
      find.byKey(const Key('contact-mobile')),
      '01712345678',
    );
    await tester.tap(find.text('Send code'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('otp-field')), '123456');
    await tester.tap(find.text('Verify and sign in'));
    await tester.pumpAndSettle();

    expect(find.byType(CompleteProfileScreen), findsOneWidget);
    expect(find.byType(HomeShell), findsNothing);
    await _saveName(tester);
    expect(router.routeInformationProvider.value.uri.path, '/account/about');
    expect(find.byType(HomeShell), findsOneWidget);
    expect(api.fullName, 'Test Customer');

    router.go('/account');
    await tester.pumpAndSettle();
    final signOut = find.text('Sign out');
    await tester.scrollUntilVisible(
      signOut,
      260,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(signOut);
    await tester.pumpAndSettle();
    expect(find.byType(SignInScreen), findsOneWidget);
    expect(find.byType(HomeShell), findsNothing);
  });

  testWidgets(
    'Returning customers enter directly when their profile is complete',
    (tester) async {
      await _launch(
        tester,
        _AuthApi(signedIn: true, fullName: 'Test Customer'),
      );
      expect(find.byType(HomeShell), findsOneWidget);
      expect(find.byType(SignInScreen), findsNothing);
      expect(find.byType(CompleteProfileScreen), findsNothing);
    },
  );

  testWidgets(
    'A legacy profile without a name can be filled without erasing email',
    (tester) async {
      final api = _AuthApi(signedIn: true, email: 'customer@example.com');
      await _launch(tester, api);
      expect(find.byType(CompleteProfileScreen), findsOneWidget);
      expect(find.byType(HomeShell), findsNothing);
      await _saveName(tester);
      expect(api.fullName, 'Test Customer');
      expect(api.email, 'customer@example.com');
      expect(find.byType(HomeShell), findsOneWidget);
    },
  );
}

Future<ProviderContainer> _launch(WidgetTester tester, _AuthApi api) async {
  SharedPreferences.setMockInitialValues({});
  final container = ProviderContainer(
    overrides: [apiClientProvider.overrideWith((_) async => api)],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(container: container, child: const BcarzApp()),
  );
  await tester.pumpAndSettle();
  return container;
}

Future<void> _saveName(WidgetTester tester) async {
  await tester.enterText(
    find.byKey(const Key('full-name-field')),
    'Test Customer',
  );
  await tester.tap(find.text('Save profile and continue'));
  await tester.pumpAndSettle();
}

class _AuthApi extends Fake implements ApiClient {
  _AuthApi({
    this.signedIn = false,
    this.profileRequired = false,
    this.fullName,
    this.email,
  });

  bool signedIn;
  bool profileRequired;
  String? fullName;
  String? email;

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? query}) async {
    switch (path) {
      case 'auth/session':
        if (!signedIn) throw ApiError(401, 'SIGN_IN_REQUIRED');
        return {
          'verified': true,
          'profileRequired': profileRequired,
          'fullName': fullName,
        };
      case 'auth/profile':
        return {'fullName': fullName, 'email': email};
      default:
        return [];
    }
  }

  @override
  Future<dynamic> post(String path, {Object? body}) async {
    switch (path) {
      case 'auth/phone/challenges':
        return {'demoCode': '123456'};
      case 'auth/phone/verification':
        signedIn = true;
        return {'profileRequired': profileRequired};
      case 'auth/profile':
        if (!profileRequired) return {'profileRequired': false};
        await patch(path, body!);
        profileRequired = false;
        return {'profileRequired': false};
      case 'auth/logout':
        signedIn = false;
        return {'signedOut': true};
      default:
        throw StateError('Unexpected POST $path');
    }
  }

  @override
  Future<dynamic> patch(String path, Object body) async {
    final fields = body as Map<String, dynamic>;
    fullName = fields['fullName'] as String;
    email = fields['email'] as String?;
    return {'fullName': fullName, 'email': email};
  }
}
