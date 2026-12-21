import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../api/api_client.dart';
import '../../i18n/t.dart';
import '../../models/models.dart';
import '../../state/api_provider.dart';
import '../../widgets/common.dart';

/// Post-checkout status: polls the booking every 4s for up to 45s,
/// mirroring the web /payment-return page: checking -> paid / review /
/// unverified (plus sign-in and unknown states).
class PaymentStatusScreen extends ConsumerStatefulWidget {
  const PaymentStatusScreen({super.key, required this.bookingId});
  final String bookingId;

  @override
  ConsumerState<PaymentStatusScreen> createState() => _PaymentStatusScreenState();
}

enum _PaymentState { checking, paid, review, unverified, signIn, unknown }

class _PaymentStatusScreenState extends ConsumerState<PaymentStatusScreen> {
  _PaymentState _state = _PaymentState.checking;
  Booking? _booking;
  Timer? _timer;
  DateTime? _deadline;

  @override
  void initState() {
    super.initState();
    _deadline = DateTime.now().toUtc().add(const Duration(seconds: 45));
    _check();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _check() async {
    _timer?.cancel();
    try {
      final client = await ref.read(apiClientProvider.future);
      final json = await client.get('bookings/${widget.bookingId}') as Map<String, dynamic>;
      final booking = Booking.fromJson(json);
      if (!mounted) return;
      setState(() => _booking = booking);
      if (booking.paymentReview) {
        setState(() => _state = _PaymentState.review);
      } else if (booking.paidPaisa != null) {
        setState(() => _state = _PaymentState.paid);
      } else if (DateTime.now().toUtc().isBefore(_deadline!)) {
        _timer = Timer(const Duration(seconds: 4), _check);
      } else {
        setState(() => _state = _PaymentState.unverified);
      }
    } on ApiError catch (error) {
      if (!mounted) return;
      if (error.status == 401) {
        setState(() => _state = _PaymentState.signIn);
      } else if (error.status == 404) {
        setState(() => _state = _PaymentState.unknown);
      } else if (DateTime.now().toUtc().isBefore(_deadline!)) {
        _timer = Timer(const Duration(seconds: 4), _check);
      } else {
        setState(() => _state = _PaymentState.unverified);
      }
    } catch (_) {
      if (!mounted) return;
      if (DateTime.now().toUtc().isBefore(_deadline!)) {
        _timer = Timer(const Duration(seconds: 4), _check);
      } else {
        setState(() => _state = _PaymentState.unverified);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final scheme = Theme.of(context).colorScheme;
    final message = switch (_state) {
      _PaymentState.checking => t('Checking your payment with the provider…', 'পেমেন্ট যাচাই করা হচ্ছে…'),
      _PaymentState.paid => t('Your advance payment was verified.', 'আপনার অগ্রিম পেমেন্ট যাচাই হয়েছে।'),
      _PaymentState.review => t(
          'Your payment needs review. Please do not pay again. Contact support with your Booking ID.',
          'পেমেন্ট পর্যালোচনায় আছে। আবার পরিশোধ করবেন না। বুকিং আইডি দিয়ে সহায়তায় যোগাযোগ করুন।'),
      _PaymentState.signIn =>
        t('Sign in to see the verified status in My Bookings.', 'যাচাইকৃত অবস্থা দেখতে সাইন ইন করে আমার বুকিং দেখুন।'),
      _PaymentState.unverified => t(
          'Payment has not been verified yet. If you were charged, check again before trying to pay.',
          'পেমেন্ট এখনও যাচাই হয়নি। টাকা কাটা হয়ে থাকলে আবার পরিশোধের আগে অবস্থা দেখুন।'),
      _PaymentState.unknown =>
        t('Open My Bookings to check the status of your trip.', 'যাত্রার অবস্থা দেখতে আমার বুকিং খুলুন।'),
    };

    return Scaffold(
      appBar: AppBar(title: Text(t('Payment status', 'পেমেন্টের অবস্থা'))),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              if (_state == _PaymentState.checking)
                const CircularProgressIndicator()
              else
                Icon(
                  _state == _PaymentState.paid
                      ? Icons.check_circle_outline
                      : _state == _PaymentState.review || _state == _PaymentState.unverified
                          ? Icons.help_outline
                          : Icons.receipt_long_outlined,
                  size: 48,
                  color: _state == _PaymentState.paid
                      ? scheme.secondary
                      : scheme.onSurfaceVariant,
                ),
              const SizedBox(height: 16),
              if (_booking != null) BookingIdChip(bookingCode: _booking!.bookingCode),
              const SizedBox(height: 16),
              Text(message, textAlign: TextAlign.center, style: const TextStyle(fontSize: 15)),
              const SizedBox(height: 24),
              FilledButton(
                onPressed: () {
                  if (_state == _PaymentState.signIn) {
                    context.go('/sign-in?next=/bookings');
                  } else if (_state == _PaymentState.paid) {
                    context.go('/bookings/${widget.bookingId}');
                  } else {
                    context.go('/bookings');
                  }
                },
                child: Text(t('My Bookings', 'আমার বুকিং')),
              ),
              if (_state == _PaymentState.unverified)
                TextButton(
                  onPressed: () {
                    setState(() {
                      _state = _PaymentState.checking;
                      _deadline = DateTime.now().toUtc().add(const Duration(seconds: 45));
                    });
                    _check();
                  },
                  child: Text(t('Check again', 'আবার যাচাই করুন')),
                ),
              if (_state == _PaymentState.review || _state == _PaymentState.unverified)
                TextButton.icon(
                  onPressed: () => context.go('/account/support'),
                  icon: const Icon(Icons.support_agent, size: 18),
                  label: Text(t('Contact support', 'সহায়তা')),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
