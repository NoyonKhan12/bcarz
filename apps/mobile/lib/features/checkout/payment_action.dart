import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../api/api_client.dart';
import '../../format/money.dart';
import '../../i18n/error_messages.dart';
import '../../i18n/t.dart';
import '../../models/models.dart';
import '../../state/api_provider.dart';
import '../../state/session_provider.dart';

/// Advance payment panel. Mirrors payment-action.tsx:
/// - Online: first call returns the method list; the chosen method reuses
///   the same transaction (re-POST with {method}); the hosted page opens in
///   a custom tab / SFSafariViewController and the app polls on resume.
/// - Demo (onlinePayments=false): "Confirm booking" calls POST demo-payment
///   which instantly confirms. A 404 (non-demo server) degrades to the
///   web-parity "payment unavailable, contact support" notice.
class PaymentAction extends ConsumerStatefulWidget {
  const PaymentAction({
    super.key,
    required this.bookingId,
    required this.amountPaisa,
    required this.onlinePayments,
    required this.onPaid,
  });

  final String bookingId;
  final String amountPaisa;
  final bool onlinePayments;
  final VoidCallback onPaid;

  @override
  ConsumerState<PaymentAction> createState() => _PaymentActionState();
}

class _PaymentActionState extends ConsumerState<PaymentAction> with WidgetsBindingObserver {
  bool _busy = false;
  bool _emailRequired = false;
  String? _error;
  List<PaymentMethod> _methods = const [];
  String _selected = 'hosted';
  final TextEditingController _email = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _email.dispose();
    super.dispose();
  }

  /// Returning from the hosted checkout custom tab: jump to the payment
  /// status screen, which polls the booking like the web /payment-return.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _launched) {
      _launched = false;
      context.go('/payment-status/${widget.bookingId}');
    }
  }

  bool _launched = false;

  Future<void> _pay({String? method}) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final client = await ref.read(apiClientProvider.future);
      final body = <String, dynamic>{
        if (_emailRequired && _methods.isEmpty) 'email': _email.text.trim(),
        if (method != null) 'method': method,
      };
      final json = await client.post('bookings/${widget.bookingId}/payment-attempts', body: body)
          as Map<String, dynamic>;
      final session = PaymentSession.fromJson(json);
      if (method == null && session.methods.isNotEmpty) {
        // First open: present the method list, keep the same transaction.
        setState(() {
          _methods = session.methods;
          _busy = false;
        });
        return;
      }
      final url = Uri.parse(session.checkoutUrl);
      _launched = true;
      HapticFeedback.mediumImpact();
      await launchUrl(url, mode: LaunchMode.inAppBrowserView);
    } on ApiError catch (error) {
      if (!mounted) return;
      final code = error.status == 401 ? 'SIGN_IN_REQUIRED' : error.code;
      if (code == 'PAYMENT_EMAIL_REQUIRED') {
        setState(() => _emailRequired = true);
      } else if (code == 'PAYMENT_METHOD_UNAVAILABLE') {
        setState(() => _selected = 'hosted');
      }
      setState(() => _error = code);
      if (code == 'SIGN_IN_REQUIRED') {
        ref.read(sessionProvider.notifier).handleUnauthorized();
        if (mounted) context.go('/sign-in?next=/bookings');
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'PAYMENT_GATEWAY_UNAVAILABLE');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _demoPay() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final client = await ref.read(apiClientProvider.future);
      await client.post('bookings/${widget.bookingId}/demo-payment');
      if (!mounted) return;
      HapticFeedback.mediumImpact();
      widget.onPaid();
    } on ApiError catch (error) {
      if (!mounted) return;
      if (error.status == 401) {
        ref.read(sessionProvider.notifier).handleUnauthorized();
        context.go('/sign-in?next=/bookings');
        return;
      }
      setState(() => _error = error.status == 404 ? 'PAYMENT_UNAVAILABLE' : error.code);
    } catch (_) {
      if (mounted) setState(() => _error = 'PAYMENT_GATEWAY_UNAVAILABLE');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final language = LanguageProvider.of(context);
    final bangla = language == AppLanguage.bn;
    final amount = formatMoney(widget.amountPaisa, bangla: bangla);
    final fallback = !widget.onlinePayments ||
        _error == 'PAYMENT_UNAVAILABLE' ||
        _error == 'PAYMENT_GATEWAY_UNAVAILABLE' ||
        _error == 'PAYMENT_NOT_REQUIRED';

    if (fallback) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (_error == 'PAYMENT_NOT_REQUIRED')
            Text(t('No online advance is required for this trip.', 'এই যাত্রায় অনলাইনে অগ্রিম দিতে হবে না।'))
          else ...[
            // Demo mode: instant confirmation; 404 degrades to the notice.
            FilledButton.icon(
              onPressed: _busy ? null : _demoPay,
              icon: _busy
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.check_circle_outline),
              label: Text(_busy ? t('Please wait…', 'অপেক্ষা করুন…') : t('Confirm booking', 'বুকিং নিশ্চিত করুন')),
            ),
            if (_error == 'PAYMENT_UNAVAILABLE') ...[
              const SizedBox(height: 12),
              Text(
                t(
                  'Online payment is currently unavailable. Your booking stays visible in My Bookings.',
                  'অনলাইন পেমেন্ট এখন উপলভ্য নয়। আমার বুকিংয়ে আপনার বুকিংটি দেখতে পাবেন।',
                ),
                style: TextStyle(fontSize: 13),
              ),
            ],
            const SizedBox(height: 8),
            TextButton.icon(
              onPressed: () => context.go('/account/support'),
              icon: const Icon(Icons.support_agent, size: 18),
              label: Text(t('Contact booking support', 'বুকিং সহায়তা')),
            ),
          ],
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (_emailRequired && _methods.isEmpty) ...[
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: TextField(
              controller: _email,
              keyboardType: TextInputType.emailAddress,
              decoration: InputDecoration(labelText: t('Email for the payment receipt', 'পেমেন্ট রসিদের ইমেইল')),
            ),
          ),
        ],
        if (_methods.isNotEmpty) ...[
          Text(t('Payment method', 'পেমেন্ট পদ্ধতি'), style: const TextStyle(fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          RadioGroup<String>(
            groupValue: _selected,
            onChanged: (String? value) {
              if (value == null) return;
              HapticFeedback.selectionClick();
              setState(() => _selected = value);
            },
            child: Column(
              children: [
                for (final method in _methods)
                  RadioListTile<String>(
                    value: method.id,
                    title: Text(method.label, style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text(
                      method.category == 'wallet'
                          ? t('Mobile wallet', 'মোবাইল ওয়ালেট')
                          : method.category == 'card'
                              ? t('Card', 'কার্ড')
                              : t('Internet banking', 'ইন্টারনেট ব্যাংকিং'),
                    ),
                    contentPadding: EdgeInsets.zero,
                    dense: true,
                  ),
                RadioListTile<String>(
                  value: 'hosted',
                  title: Text(t('All payment methods', 'সব পেমেন্ট পদ্ধতি'),
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: const Text('SSLCOMMERZ'),
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
        ],
        FilledButton(
          onPressed: _busy ? null : () => _pay(method: _methods.isNotEmpty ? _selected : null),
          child: _busy
              ? Text(t('Opening checkout…', 'চেকআউট খোলা হচ্ছে…'))
              : Text(
                  _methods.isNotEmpty
                      ? (bangla ? '$amount পরিশোধ করুন' : 'Pay $amount')
                      : t('Choose payment method', 'পেমেন্ট পদ্ধতি বেছে নিন'),
                ),
        ),
        const SizedBox(height: 8),
        Text(
          t('Payment is handled securely by SSLCOMMERZ.', 'নিরাপদ পেমেন্ট পরিচালনা করে SSLCOMMERZ।'),
          style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
        ),
        if (_error != null) ...[
          const SizedBox(height: 8),
          if (_error == 'PAYMENT_STARTING')
            Text(t('Your checkout is being prepared. Try again in a few seconds.', 'চেকআউট প্রস্তুত হচ্ছে। কয়েক সেকেন্ড পরে আবার চেষ্টা করুন।'), style: const TextStyle(fontSize: 13))
          else if (_error == 'BOOKING_NOT_PAYABLE')
            Text(t('This reservation can no longer accept payment. Open My Bookings to check its status.', 'এই বুকিংয়ে আর পেমেন্ট নেওয়া যাবে না। অবস্থা জানতে আমার বুকিং দেখুন।'), style: const TextStyle(fontSize: 13))
          else if (_error == 'PAYMENT_UNDER_REVIEW')
            Text(t('Your payment is under review. Please do not pay again.', 'আপনার পেমেন্ট পর্যালোচনায় আছে। অনুগ্রহ করে আবার পেমেন্ট করবেন না।'), style: const TextStyle(fontSize: 13))
          else if (_error == 'PAYMENT_METHOD_UNAVAILABLE')
            Text(t('This method is unavailable. Try All payment methods.', 'এই পদ্ধতিটি উপলভ্য নয়। সব পেমেন্ট পদ্ধতি থেকে বেছে নিন।'), style: const TextStyle(fontSize: 13))
          else if (_error != 'PAYMENT_EMAIL_REQUIRED' && _error != 'SIGN_IN_REQUIRED')
            Text(messageForLanguage(_error!, language), style: const TextStyle(fontSize: 13)),
        ],
      ],
    );
  }
}
