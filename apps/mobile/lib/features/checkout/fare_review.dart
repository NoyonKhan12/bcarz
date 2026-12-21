import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:uuid/uuid.dart';

import '../../api/api_client.dart';
import '../../format/dates.dart';
import '../../format/money.dart';
import '../../i18n/domain_labels.dart';
import '../../i18n/error_messages.dart';
import '../../i18n/t.dart';
import '../../models/models.dart';
import '../../state/api_provider.dart';
import '../../state/booking_form_provider.dart';
import '../../state/draft_provider.dart';
import '../../state/session_provider.dart';
import '../../widgets/common.dart';
import 'payment_action.dart';

/// Step 2 of the booking flow: quote -> Book trip (hold) -> payment panel.
/// Mirrors checkout.tsx: quote errors map to bilingual copy; QUOTE_EXPIRED
/// offers "Refresh fare"; the hold panel shows the advance, total, balance
/// and reservation expiry with the PaymentAction (or demo pay).
class FareReview extends ConsumerStatefulWidget {
  const FareReview({super.key, required this.onEditTrip});

  final VoidCallback onEditTrip;

  @override
  ConsumerState<FareReview> createState() => _FareReviewState();
}

class _FareReviewState extends ConsumerState<FareReview> {
  Quote? _quote;
  HeldBooking? _booking;
  bool _pending = false;
  String? _quoteError;
  String? _bookingError;
  String? _quoteRequestKey;
  String? _quoteRequestPayload;
  String? _bookingRequestKey;
  String? _bookingRequestQuoteId;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadQuote());
  }

  void _loadQuote() {
    final form = ref.read(bookingFormProvider);
    final session = ref.read(sessionProvider);
    if (!session.isSignedIn || session.needsProfile) return;
    setState(() {
      _quote = null;
      _quoteError = null;
    });
    _fetchQuote(form);
  }

  Future<void> _fetchQuote(BookingFormState form) async {
    try {
      final client = await ref.read(apiClientProvider.future);
      final at = quoteInstant(form.date, form.time);
      if (at == null) throw ApiError(400, 'INVALID_QUOTE');
      final body = <String, dynamic>{
        'service': form.service,
        'pickup': form.pickupZone,
        'destination': form.dropoffZone,
        'vehicleClass': form.selectedClass,
        'at': at,
        'pickupLocation': form.pickupLocation.toJson(),
        'dropoffLocation': form.dropoffLocation.toJson(),
        if (form.pickupRegion.isNotEmpty) 'pickupRegion': form.pickupRegion,
        if (form.dropoffRegion.isNotEmpty) 'dropoffRegion': form.dropoffRegion,
      };
      if (form.isRoundTrip) {
        final returnAt = quoteInstant(form.returnDate, form.returnTime);
        if (returnAt == null) throw ApiError(400, 'INVALID_RETURN_TIME');
        body['returnAt'] = returnAt;
      }
      final payload = body.toString();
      if (_quoteRequestPayload != payload || _quoteRequestKey == null) {
        _quoteRequestKey = const Uuid().v4();
        _quoteRequestPayload = payload;
      }
      body['idempotencyKey'] = _quoteRequestKey;
      final json = await client.post('quotes', body: body) as Map<String, dynamic>;
      if (!mounted) return;
      setState(() => _quote = Quote.fromJson(json));
    } on ApiError catch (error) {
      if (!mounted) return;
      if (error.status == 401) {
        ref.read(sessionProvider.notifier).handleUnauthorized();
        context.go('/sign-in?next=/');
        return;
      }
      setState(() => _quoteError = errorCode(error));
    } catch (_) {
      if (mounted) setState(() => _quoteError = 'REQUEST_FAILED');
    }
  }

  Future<void> _bookTrip(Quote quote) async {
    setState(() => _pending = true);
    try {
      if (_bookingRequestQuoteId != quote.id || _bookingRequestKey == null) {
        _bookingRequestKey = const Uuid().v4();
        _bookingRequestQuoteId = quote.id;
      }
      final client = await ref.read(apiClientProvider.future);
      final json = await client.post('bookings', body: {
        'quoteId': quote.id,
        'idempotencyKey': _bookingRequestKey,
      }) as Map<String, dynamic>;
      if (!mounted) return;
      HapticFeedback.mediumImpact();
      setState(() {
        _booking = HeldBooking.fromJson(json);
      });
      await ref.read(draftProvider.notifier).clear();
    } on ApiError catch (error) {
      if (!mounted) return;
      if (error.status == 401) {
        ref.read(sessionProvider.notifier).handleUnauthorized();
        context.go('/sign-in?next=/');
        return;
      }
      setState(() => _bookingError = errorCode(error));
    } catch (_) {
      if (mounted) setState(() => _bookingError = 'REQUEST_FAILED');
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  void _retryQuote() {
    setState(() {
      _quote = null;
      _quoteError = null;
      _bookingError = null;
    });
    _loadQuote();
  }

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final language = LanguageProvider.of(context);
    final bangla = language == AppLanguage.bn;
    final form = ref.watch(bookingFormProvider);
    final session = ref.watch(sessionProvider);
    final scheme = Theme.of(context).colorScheme;
    final error = _quoteError ?? _bookingError;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                t('Review and book', 'পর্যালোচনা ও বুকিং'),
                style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
              ),
            ),
            TextButton(onPressed: widget.onEditTrip, child: Text(t('Edit trip', 'যাত্রার তথ্য বদলান'))),
          ],
        ),
        const SizedBox(height: 4),
        _TripRecap(t: t, bangla: bangla, form: form),
        const SizedBox(height: 16),

        if (session.status == SessionStatus.signedOut)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 16),
            child: FilledButton.icon(
              onPressed: () => context.go('/sign-in?next=/'),
              icon: const Icon(Icons.login),
              label: Text(t('Sign in', 'সাইন ইন')),
            ),
          )
        else if (session.needsProfile)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 16),
            child: FilledButton.icon(
              onPressed: () => context.go('/complete-profile?next=/'),
              icon: const Icon(Icons.person_add),
              label: Text(t('Complete your profile', 'আপনার প্রোফাইল সম্পূর্ণ করুন')),
            ),
          )
        else if (_quote == null && _quoteError == null)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 24),
            child: Column(
              children: [
                const CircularProgressIndicator(),
                const SizedBox(height: 12),
                Text(t('Loading your fare…', 'ভাড়া হিসাব করা হচ্ছে…')),
              ],
            ),
          )
        else if (_quote != null && _booking == null) ...[
          _FareBreakdown(t: t, bangla: bangla, quote: _quote!, form: form),
          const SizedBox(height: 16),
          if (_bookingError != 'QUOTE_EXPIRED')
            FilledButton(
              onPressed: _pending ? null : () => _bookTrip(_quote!),
              child: Text(
                _pending ? t('Reserving your trip…', 'যাত্রা সংরক্ষণ করা হচ্ছে…') : t('Book trip', 'ট্রিপ বুক করুন'),
              ),
            ),
        ]
        else if (_booking != null && _quote != null) ...[
          _HoldPanel(
            t: t,
            bangla: bangla,
            booking: _booking!,
            quote: _quote!,
            onlinePayments: session.session?.onlinePayments ?? false,
            onDone: () {
              // After payment (or demo pay), jump to the live booking detail.
              context.go('/bookings/${_booking!.id}');
            },
          ),
        ],

        if (error != null) ...[
          const SizedBox(height: 16),
          if (error == 'SIGN_IN_REQUIRED')
            TextButton(
              onPressed: () => context.go('/sign-in?next=/'),
              child: Text(t('Your session expired. Sign in again.', 'সেশনের মেয়াদ শেষ। আবার সাইন ইন করুন।')),
            )
          else
            Text(
              messageForLanguage(error, language),
              style: TextStyle(color: scheme.error, fontSize: 14),
            ),
          if (error != 'SIGN_IN_REQUIRED' || _bookingError == 'QUOTE_EXPIRED')
            TextButton(
              onPressed: _retryQuote,
              child: Text(t('Refresh fare', 'ভাড়া আবার দেখুন')),
            ),
        ],
      ],
    );
  }
}

class _TripRecap extends StatelessWidget {
  const _TripRecap({required this.t, required this.bangla, required this.form});
  final Bilingual t;
  final bool bangla;
  final BookingFormState form;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final instant = quoteInstant(form.date, form.time);
    final vehicle = vehicles[form.selectedClass];
    return Card(
      color: scheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              form.isRoundTrip
                  ? tripDirectionLabels['roundTrip']!.forLanguage(bangla)
                  : '${tripDirectionLabels['oneWay']!.forLanguage(bangla)} · ${serviceNames[form.service]?.forLanguage(bangla) ?? form.service}',
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 8),
            Text(
              '${t('Pickup', 'যাত্রার স্থান')}: ${form.pickupLocation.address}',
              style: const TextStyle(fontSize: 13),
            ),
            Text(
              '${t('Drop-off', 'গন্তব্য')}: ${form.dropoffLocation.address}',
              style: const TextStyle(fontSize: 13),
            ),
            if (form.isRoundTrip)
              Text('${t('Return to', 'ফেরার গন্তব্য')}: ${form.pickupLocation.address}', style: const TextStyle(fontSize: 13)),
            Text(
              '${t('Outbound', 'যাওয়ার সময়')}: ${instant == null ? '' : formatDhaka(DateTime.parse(instant), bangla: bangla)} · ${t('Dhaka time', 'ঢাকা সময়')}',
              style: const TextStyle(fontSize: 13),
            ),
            if (vehicle != null)
              Text(
                '${t('Choose a vehicle', 'গাড়ি বেছে নিন')}: ${bangla ? vehicle.bn : vehicle.en}',
                style: const TextStyle(fontSize: 13),
              ),
          ],
        ),
      ),
    );
  }
}

class _FareBreakdown extends StatelessWidget {
  const _FareBreakdown({required this.t, required this.bangla, required this.quote, required this.form});
  final Bilingual t;
  final bool bangla;
  final Quote quote;
  final BookingFormState form;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(t('Fare breakdown', 'ভাড়ার বিবরণ'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            const SizedBox(height: 12),
            _Row(
              label: form.isRoundTrip ? t('Total fare for both legs', 'যাওয়া ও আসার মোট ভাড়া') : t('Total fare', 'মোট ভাড়া'),
              value: formatMoney(quote.fare.total, bangla: bangla),
              strong: true,
            ),
            _Row(label: t('Balance after advance', 'অগ্রিমের পর বাকি'), value: formatMoney(quote.fare.balance, bangla: bangla)),
            const Divider(),
            _Row(
              label: t('Cancellation deadline', 'বাতিল করার শেষ সময়'),
              value: '${formatDhaka(quote.cancellationAt, bangla: bangla)} · ${t('Dhaka time', 'ঢাকা সময়')}',
              valueStyle: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
            ),
            const SizedBox(height: 8),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: scheme.primaryContainer,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(t('Advance to Pay', 'অগ্রিম দিতে হবে'), style: TextStyle(fontWeight: FontWeight.w700, color: scheme.onPrimaryContainer)),
                  ),
                  Text(
                    formatMoney(quote.fare.advance, bangla: bangla),
                    style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16, color: scheme.onPrimaryContainer),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.label, required this.value, this.strong = false, this.valueStyle});
  final String label;
  final String value;
  final bool strong;
  final TextStyle? valueStyle;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(child: Text(label, style: strong ? const TextStyle(fontWeight: FontWeight.w700) : TextStyle(fontSize: 14, color: scheme.onSurfaceVariant))),
          const SizedBox(width: 12),
          Text(value, style: valueStyle ?? TextStyle(fontSize: strong ? 15 : 14, fontWeight: FontWeight.w800)),
        ],
      ),
    );
  }
}

class _HoldPanel extends StatelessWidget {
  const _HoldPanel({
    required this.t,
    required this.bangla,
    required this.booking,
    required this.quote,
        required this.onlinePayments,
    required this.onDone,
  });

  final Bilingual t;
  final bool bangla;
  final HeldBooking booking;
  final Quote quote;
  final bool onlinePayments;
  final VoidCallback onDone;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(child: Text(t('Payment', 'পেমেন্ট'), style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800))),
            const StatusPill('HELD'),
          ],
        ),
        const SizedBox(height: 12),
        BookingIdChip(bookingCode: booking.bookingCode),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                _Row(label: t('Advance to Pay', 'অগ্রিম দিতে হবে'), value: formatMoney(quote.fare.advance, bangla: bangla), strong: true),
                _Row(label: t('Total fare', 'মোট ভাড়া'), value: formatMoney(quote.fare.total, bangla: bangla)),
                _Row(label: t('Balance after advance', 'অগ্রিমের পর বাকি'), value: formatMoney(quote.fare.balance, bangla: bangla)),
                _Row(
                  label: t('Reservation expires', 'সংরক্ষণের মেয়াদ শেষ'),
                  value: formatDhaka(booking.expiresAt, bangla: bangla),
                  valueStyle: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        PaymentAction(
          bookingId: booking.id,
          amountPaisa: quote.fare.advance,
          onlinePayments: onlinePayments,
          onPaid: onDone,
        ),
        const SizedBox(height: 8),
        TextButton(
          onPressed: () => GoRouter.of(context).go('/bookings'),
          child: Text(t('View my bookings', 'আমার বুকিং দেখুন')),
        ),
      ],
    );
  }
}
