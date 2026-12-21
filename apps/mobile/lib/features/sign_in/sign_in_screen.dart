import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../api/api_client.dart';
import '../../format/phone.dart';
import '../../i18n/error_messages.dart';
import '../../i18n/t.dart';
import '../../state/api_provider.dart';
import '../../state/session_provider.dart';
import '../../theme/brand_colors.dart';
import '../../widgets/bcarz_mark.dart';
import '../../widgets/option_tabs.dart';

/// Sign-in: mobile / email tabs, six-digit OTP with 60s resend cooldown,
/// demo code chip, Google/Apple (unavailable outside HTTPS production) and
/// the identity-linking step for first-time OAuth/email users.
class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key});

  @override
  ConsumerState<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends ConsumerState<SignInScreen>
    with WidgetsBindingObserver {
  String _method = 'mobile';
  final _phone = TextEditingController();
  final _email = TextEditingController();
  String _code = '';
  bool _sent = false;
  String? _demo;
  bool _pending = false;
  String? _error;
  int _secondsLeft = 0;
  Timer? _cooldown;
  bool _linkMobile = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    _cooldown?.cancel();
    _phone.dispose();
    _email.dispose();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  void _startCooldown() {
    _cooldown?.cancel();
    setState(() => _secondsLeft = 60);
    _cooldown = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return;
      setState(() => _secondsLeft = (_secondsLeft - 1).clamp(0, 60));
      if (_secondsLeft == 0) timer.cancel();
    });
  }

  Future<void> _request({bool verify = false}) async {
    if (_pending) return;
    setState(() {
      _pending = true;
      _error = null;
    });
    final path = _method == 'mobile' ? 'auth/phone/' : 'auth/email/';
    final contact = _method == 'mobile'
        ? {'phone': _phone.text}
        : {'email': _email.text.trim()};
    try {
      final client = await ref.read(apiClientProvider.future);
      if (!verify) {
        final result = await client.post(
          '${path}challenges',
          body: contact,
        ) as Map<String, dynamic>;
        setState(() {
          _demo = result['demoCode'] as String?;
          _code = '';
          _sent = true;
        });
        _startCooldown();
      } else {
        final body = <String, dynamic>{
          ...contact,
          if (_method == 'mobile') 'link': _linkMobile,
          'code': normalizeDigits(_code),
        };
        final verification = await client.post(
          '${path}verification',
          body: body,
        ) as Map<String, dynamic>;
        if (verification['linkRequired'] == true) {
          setState(() {
            _linkMobile = true;
            _method = 'mobile';
            _sent = false;
            _code = '';
            _demo = null;
          });
          return;
        }
        HapticFeedback.mediumImpact();
        if (!mounted) return;
        await ref.read(sessionProvider.notifier).refresh();
        if (!mounted) return;
        final session = ref.read(sessionProvider);
        if (!session.isSignedIn)
          setState(() => _error = session.error ?? 'REQUEST_FAILED');
      }
    } on ApiError catch (error) {
      if (!mounted) return;
      final message = error.status == 401 ? 'INVALID_OTP' : error.code;
      setState(() => _error = message);
      if (!verify &&
          _sent &&
          (message == 'OTP_RESEND_LIMIT' || message == 'OTP_RATE_LIMIT')) {
        _startCooldown();
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'REQUEST_FAILED');
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  Future<void> _startProvider(String provider) async {
    if (_pending) return;
    setState(() {
      _pending = true;
      _error = null;
    });
    try {
      final client = await ref.read(apiClientProvider.future);
      final result = await client.post(
        'auth/oauth/$provider/start',
        body: {'intent': 'booking'},
      ) as Map<String, dynamic>;
      await launchUrl(
        Uri.parse(result['url'] as String),
        mode: LaunchMode.externalApplication,
      );
    } on ApiError catch (error) {
      if (mounted) setState(() => _error = error.code);
    } catch (_) {
      if (mounted) setState(() => _error = 'OAUTH_FAILED');
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  void _reset({String? method}) {
    setState(() {
      _method = method ?? _method;
      _sent = false;
      _code = '';
      _demo = null;
      _error = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final language = LanguageProvider.of(context);
    final bangla = language == AppLanguage.bn;
    final mobile = _method == 'mobile';
    final scheme = Theme.of(context).colorScheme;
    final session = ref.watch(sessionProvider);

    if (session.status == SessionStatus.unknown) {
      return Scaffold(
        body: Center(
          child: CircularProgressIndicator(
            semanticsLabel: t('Checking sign-in', 'সাইন-ইন যাচাই করা হচ্ছে'),
          ),
        ),
      );
    }

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 464),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 76,
                      height: 76,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: BrandColors.darkSlateGray,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                          color: BrandColors.blueGray.withValues(alpha: 0.55),
                        ),
                      ),
                      child: const BcarzMark(),
                    ),
                  ),
                  const SizedBox(height: 18),
                  Text(
                    _sent
                        ? (mobile
                              ? t('Check your phone', 'আপনার ফোন দেখুন')
                              : t('Check your email', 'আপনার ইমেইল দেখুন'))
                        : _linkMobile
                        ? t(
                            'Verify your mobile number',
                            'মোবাইল নম্বর যাচাই করুন',
                          )
                        : t('Sign in', 'সাইন ইন করুন'),
                    style: Theme.of(context).textTheme.headlineSmall
                        ?.copyWith(fontWeight: FontWeight.w800),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _sent
                        ? '${t('Enter the six-digit code sent to', 'এখানে পাঠানো ছয় সংখ্যার কোড দিন')} ${mobile ? _phone.text : _email.text}'
                        : _linkMobile
                        ? t(
                            'Verify your Bangladesh mobile number to link this sign-in method to your bCarz account.',
                            'এই সাইন-ইন পদ্ধতি bCarz অ্যাকাউন্টে যুক্ত করতে আপনার বাংলাদেশি মোবাইল নম্বর যাচাই করুন।',
                          )
                        : t(
                            'Use your mobile number or email to get a sign-in code.',
                            'সাইন-ইন কোড পেতে আপনার মোবাইল নম্বর বা ইমেইল ব্যবহার করুন।',
                          ),
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: scheme.onSurfaceVariant,
                      fontSize: 14,
                    ),
                  ),
                  const SizedBox(height: 20),
                  if (!_linkMobile) ...[
                    OptionTabs<String>(
                      options: [
                        (
                          'mobile',
                          t('Mobile', 'মোবাইল'),
                          Icons.smartphone_rounded,
                        ),
                        (
                          'email',
                          t('Email', 'ইমেইল'),
                          Icons.mail_outline_rounded,
                        ),
                      ],
                      selected: _method,
                      onChanged: _pending
                          ? null
                          : (method) {
                              HapticFeedback.selectionClick();
                              _reset(method: method);
                            },
                    ),
                    const SizedBox(height: 16),
                  ],
                  if (_sent)
                    TextField(
                      key: const Key('otp-field'),
                      autofocus: true,
                      keyboardType: TextInputType.number,
                      inputFormatters: [LengthLimitingTextInputFormatter(6)],
                      decoration: InputDecoration(
                        labelText: t('Verification code', 'যাচাই কোড'),
                        hintText: '000000',
                        counterText: '',
                      ),
                      onChanged: (value) => setState(
                        () =>
                            _code = normalizeDigits(value)
                                .replaceAll(RegExp(r'\D'), ''),
                      ),
                    )
                  else
                    TextField(
                      key: Key('contact-$_method'),
                      controller: mobile ? _phone : _email,
                      keyboardType: mobile
                          ? TextInputType.phone
                          : TextInputType.emailAddress,
                      decoration: InputDecoration(
                        labelText: mobile
                            ? t('Mobile number', 'মোবাইল নম্বর')
                            : t('Email address', 'ইমেইল ঠিকানা'),
                        hintText: mobile ? '01712 345678' : 'you@example.com',
                      ),
                    ),
                  if (_sent && _demo != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: scheme.primaryContainer,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          '${t('Demo code', 'ডেমো কোড')}  ${_demo!}',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            color: scheme.onPrimaryContainer,
                          ),
                        ),
                      ),
                    ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _pending ? null : () => _request(verify: _sent),
                    child: Text(
                      _pending
                          ? t('Please wait…', 'অপেক্ষা করুন…')
                          : _sent
                          ? t('Verify and sign in', 'যাচাই করে সাইন ইন করুন')
                          : t('Send code', 'কোড পাঠান'),
                    ),
                  ),
                  if (_sent) ...[
                    const SizedBox(height: 8),
                    Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      children: [
                        TextButton(
                          onPressed: _pending ? null : _reset,
                          child: Text(
                            mobile
                                ? t('Change number', 'নম্বর বদলান')
                                : t('Change email', 'ইমেইল বদলান'),
                          ),
                        ),
                        TextButton(
                          onPressed: _pending || _secondsLeft > 0
                              ? null
                              : () => _request(verify: false),
                          child: Text(
                            _secondsLeft > 0
                                ? (bangla
                                      ? '$_secondsLeft সেকেন্ড পর আবার পাঠান'
                                      : 'Resend in ${_secondsLeft}s')
                                : t('Resend code', 'আবার কোড পাঠান'),
                          ),
                        ),
                      ],
                    ),
                  ],
                  if (_error != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      messageForLanguage(_error!, language),
                      textAlign: TextAlign.center,
                      style: TextStyle(color: scheme.error, fontSize: 13),
                    ),
                  ],
                  if (!_sent && !_linkMobile) ...[
                    const SizedBox(height: 24),
                    Row(
                      children: [
                        const Expanded(child: Divider()),
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                          child: Text(
                            t('More sign-in methods', 'আরও সাইন-ইন পদ্ধতি'),
                            style: TextStyle(
                              fontSize: 12,
                              color: scheme.onSurfaceVariant,
                            ),
                          ),
                        ),
                        const Expanded(child: Divider()),
                      ],
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: _pending
                          ? null
                          : () => _startProvider('google'),
                      icon: const Icon(Icons.g_mobiledata, size: 22),
                      label: Text(
                        t('Continue with Google', 'Google দিয়ে এগিয়ে যান'),
                      ),
                    ),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _pending
                          ? null
                          : () => _startProvider('apple'),
                      icon: const Icon(Icons.apple, size: 20),
                      label: Text(
                        t('Continue with Apple', 'Apple দিয়ে এগিয়ে যান'),
                      ),
                    ),
                  ],
                  if (_linkMobile)
                    TextButton(
                      onPressed: _pending
                          ? null
                          : () => setState(() {
                              _linkMobile = false;
                              _error = null;
                            }),
                      child: Text(
                        t(
                          'Use another sign-in method',
                          'অন্য সাইন-ইন পদ্ধতি ব্যবহার করুন',
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
