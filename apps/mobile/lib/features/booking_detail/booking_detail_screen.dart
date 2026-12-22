import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../api/api_client.dart';
import '../../format/dates.dart';
import '../../format/money.dart';
import '../../i18n/domain_labels.dart';
import '../../i18n/error_messages.dart';
import '../../i18n/t.dart';
import '../../models/models.dart';
import '../../state/booking_detail_provider.dart';
import '../../state/session_provider.dart';
import '../../widgets/booking_route.dart';
import '../../widgets/common.dart';
import '../checkout/payment_action.dart';
import 'live_status/assignment_card.dart';
import 'live_status/countdown_chips.dart';
import 'live_status/status_timeline.dart';

/// Booking detail with the app-exclusive live status: status timeline,
/// hold/cancellation/pickup countdowns, driver + vehicle assignment card,
/// payment summary, retry checkout and the cancel flow.
class BookingDetailScreen extends ConsumerStatefulWidget {
  const BookingDetailScreen({super.key, required this.bookingId});
  final String bookingId;

  @override
  ConsumerState<BookingDetailScreen> createState() =>
      _BookingDetailScreenState();
}

class _BookingDetailScreenState extends ConsumerState<BookingDetailScreen>
    with WidgetsBindingObserver {
  Timer? _ticker;
  bool _cancelling = false;
  String? _cancelError;
  bool _rescheduling = false;
  String? _rescheduleError;
  bool _rescheduleTimeInvalid = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // 1s ticker drives the countdown chips; polls re-sync the truth.
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final controller = ref.read(
      bookingDetailProvider(widget.bookingId).notifier,
    );
    controller.setPaused(state != AppLifecycleState.resumed);
  }

  Future<void> _cancel() async {
    setState(() {
      _cancelling = true;
      _cancelError = null;
    });
    try {
      HapticFeedback.mediumImpact();
      await ref.read(bookingDetailProvider(widget.bookingId).notifier).cancel();
    } on ApiError catch (error) {
      if (mounted) {
        setState(
          () => _cancelError = error.status == 401
              ? 'SIGN_IN_REQUIRED'
              : error.code,
        );
      }
    } catch (_) {
      if (mounted) setState(() => _cancelError = 'REQUEST_FAILED');
    } finally {
      if (mounted) setState(() => _cancelling = false);
    }
  }

  Future<void> _confirmCancellation(Bilingual t) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) {
        final scheme = Theme.of(context).colorScheme;
        return AlertDialog(
          icon: Icon(Icons.cancel_outlined, color: scheme.error),
          title: Text(t('Cancel booking?', 'বুকিং বাতিল করবেন?')),
          content: Text(
            t(
              'Cancelling releases the reserved vehicle.',
              'বাতিল করলে সংরক্ষিত গাড়িটি ছেড়ে দেওয়া হবে।',
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: Text(t('Keep booking', 'বুকিং রাখুন')),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(true),
              style: FilledButton.styleFrom(
                backgroundColor: scheme.error,
                foregroundColor: scheme.onError,
              ),
              child: Text(t('Confirm cancellation', 'বাতিল নিশ্চিত করুন')),
            ),
          ],
        );
      },
    );
    if (!mounted || confirmed != true || _cancelling) return;
    final booking = ref.read(bookingDetailProvider(widget.bookingId)).booking;
    final session = ref.read(sessionProvider);
    if (booking != null && _cancellable(booking, session)) await _cancel();
  }

  Future<void> _pickRescheduleTime() async {
    if (_rescheduling) return;
    final bangla = LanguageProvider.of(context) == AppLanguage.bn;
    final nowDhakaLocal = nowDhaka;
    final pickedDate = await showDatePicker(
      context: context,
      initialDate: nowDhakaLocal,
      firstDate: nowDhakaLocal,
      lastDate: nowDhakaLocal.add(const Duration(days: 60)),
      locale: bangla ? const Locale('bn', 'BD') : const Locale('en', 'BD'),
    );
    if (pickedDate == null || !mounted) return;
    final pickedTime = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(nowDhakaLocal),
    );
    if (pickedTime == null || !mounted) return;
    final date =
        '${pickedDate.year.toString().padLeft(4, '0')}-${pickedDate.month.toString().padLeft(2, '0')}-${pickedDate.day.toString().padLeft(2, '0')}';
    final time =
        '${pickedTime.hour.toString().padLeft(2, '0')}:${pickedTime.minute.toString().padLeft(2, '0')}';
    final at = quoteInstant(date, time);
    if (at == null) {
      setState(() => _rescheduleTimeInvalid = true);
      return;
    }
    setState(() {
      _rescheduling = true;
      _rescheduleError = null;
      _rescheduleTimeInvalid = false;
    });
    try {
      HapticFeedback.mediumImpact();
      await ref
          .read(bookingDetailProvider(widget.bookingId).notifier)
          .reschedule(at);
    } on ApiError catch (error) {
      if (mounted) {
        setState(
          () => _rescheduleError = error.status == 401
              ? 'SIGN_IN_REQUIRED'
              : error.code,
        );
      }
    } catch (_) {
      if (mounted) setState(() => _rescheduleError = 'REQUEST_FAILED');
    } finally {
      if (mounted) setState(() => _rescheduling = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final language = LanguageProvider.of(context);
    final bangla = language == AppLanguage.bn;
    final detail = ref.watch(bookingDetailProvider(widget.bookingId));
    final booking = detail.booking;
    final controller = ref.read(
      bookingDetailProvider(widget.bookingId).notifier,
    );
    final title = t('Booking details', 'বুকিংয়ের বিবরণ');
    if (booking == null) {
      final error = detail.error;
      return Scaffold(
        appBar: AppBar(title: Text(title)),
        body: error == null
            ? Center(
                child: CircularProgressIndicator(
                  semanticsLabel: t(
                    'Loading your booking',
                    'আপনার বুকিং লোড হচ্ছে',
                  ),
                ),
              )
            : Center(
                child: ErrorView(
                  message: messageForLanguage(error, language),
                  onRetry: controller.refresh,
                ),
              ),
      );
    }

    final session = ref.watch(sessionProvider);
    final assignment = booking.isActive
        ? ref.watch(bookingAssignmentProvider(widget.bookingId)).value
        : null;
    final canCancel = _cancellable(booking, session);
    // Round-trip reschedule isn't offered here: shifting the outbound leg alone could violate
    // the 24h outbound-to-return window the original booking's quote satisfied (web parity).
    final canReschedule =
        (booking.status == 'HELD' || booking.status == 'CONFIRMED') &&
        booking.service != 'return';
    final scheme = Theme.of(context).colorScheme;
    final sections = [
      _BookingOverview(booking: booking, bangla: bangla),
      if (booking.isActive &&
          (booking.status != 'HELD' || assignment?.isEmpty == false))
        AssignmentCard(
          key: const ValueKey('assignment'),
          assignment: assignment,
          bangla: bangla,
        ),
      _TripCard(
        key: const ValueKey('trip'),
        t: t,
        bangla: bangla,
        booking: booking,
      ),
      _PaymentCard(
        key: const ValueKey('payments'),
        t: t,
        bangla: bangla,
        booking: booking,
        onlinePayments: session.session?.onlinePayments ?? false,
        onPaid: controller.refresh,
      ),
      if (canCancel || canReschedule || _cancelError != null || _rescheduleError != null)
        SectionCard(
          key: const ValueKey('manage'),
          title: t('Manage booking', 'বুকিং পরিচালনা'),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              if (canReschedule)
                OutlinedButton.icon(
                  onPressed: _rescheduling ? null : _pickRescheduleTime,
                  icon: const Icon(Icons.schedule_outlined, size: 18),
                  label: Text(
                    _rescheduling
                        ? t('Rescheduling…', 'সময় পরিবর্তন হচ্ছে…')
                        : t('Change pickup time', 'যাত্রার সময় পরিবর্তন করুন'),
                  ),
                ),
              if (_rescheduleTimeInvalid)
                Text(
                  t(
                    'Choose a pickup time in the future.',
                    'ভবিষ্যতের একটি সময় বেছে নিন।',
                  ),
                  style: TextStyle(color: scheme.error),
                ),
              if (_rescheduleError != null)
                Text(
                  messageForLanguage(_rescheduleError!, language),
                  style: TextStyle(color: scheme.error),
                ),
              if (canCancel)
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: scheme.error,
                    side: BorderSide(color: scheme.error),
                  ),
                  onPressed: _cancelling ? null : () => _confirmCancellation(t),
                  icon: const Icon(Icons.cancel_outlined, size: 18),
                  label: Text(
                    _cancelling
                        ? t('Cancelling…', 'বাতিল হচ্ছে…')
                        : t('Cancel booking', 'বুকিং বাতিল করুন'),
                  ),
                ),
              if (_cancelError != null)
                Text(
                  messageForLanguage(_cancelError!, language),
                  style: TextStyle(color: scheme.error),
                ),
            ],
          ),
        ),
    ];

    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: RefreshIndicator(
        onRefresh: controller.refresh,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 640),
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 16,
                children: sections,
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// Web parity: HELD bookings cancel while unexpired; demo-confirmed
  /// bookings (no online payment) cancel before the deadline.
  bool _cancellable(Booking booking, SessionState session) {
    if (booking.status == 'HELD')
      return booking.expiresAt.isAfter(DateTime.now().toUtc());
    final demo = session.session?.demo ?? false;
    final onlinePayments = session.session?.onlinePayments ?? false;
    if (!demo || onlinePayments || booking.paidPaisa != null) return false;
    return booking.status == 'CONFIRMED' &&
        booking.cancellationAt.isAfter(DateTime.now().toUtc());
  }
}

class _BookingOverview extends StatelessWidget {
  const _BookingOverview({required this.booking, required this.bangla});

  final Booking booking;
  final bool bangla;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final service = booking.service == 'airport'
        ? airportTransferLabels[airportDirectionForDestination(
            booking.destinationZone,
          )]
        : serviceNames[booking.service];
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              spacing: 12,
              runSpacing: 8,
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  service?.forLanguage(bangla) ?? booking.service,
                  style: theme.textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w800,
                  ),
                ),
                StatusPill(booking.status, compact: true),
              ],
            ),
            const SizedBox(height: 12),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: BookingIdChip(bookingCode: booking.bookingCode),
            ),
            CountdownChips(booking: booking, bangla: bangla),
            const Divider(height: 24),
            StatusTimeline(booking: booking),
          ],
        ),
      ),
    );
  }
}

class _TripCard extends StatelessWidget {
  const _TripCard({
    super.key,
    required this.t,
    required this.bangla,
    required this.booking,
  });

  final Bilingual t;
  final bool bangla;
  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final vehicle = vehicles[booking.vehicleClass];
    final returnAt = booking.returnAt;
    final held = booking.status == 'HELD';
    final canCancel =
        booking.status == 'CONFIRMED' &&
        booking.cancellationAt.isAfter(DateTime.now().toUtc());
    final caption = theme.textTheme.bodySmall?.copyWith(
      color: scheme.onSurfaceVariant,
    );
    final vehiclePlaceholder = Container(
      width: 76,
      height: 56,
      color: scheme.surfaceContainerHighest,
      child: Icon(Icons.directions_car_outlined, color: scheme.primary),
    );

    return SectionCard(
      title: t('Trip details', 'যাত্রার বিবরণ'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 18,
        children: [
          BookingRoute(
            booking: booking,
            showRegions: true,
            onOpenPin: _openPin,
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 12,
                runSpacing: 4,
                children: [
                  Text(
                    t('Schedule', 'সময়সূচি'),
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  Text(t('Dhaka time', 'ঢাকা সময়'), style: caption),
                ],
              ),
              _TripTime(
                icon: Icons.schedule_rounded,
                label: t('Pickup time', 'যাত্রার সময়'),
                value: formatDhaka(booking.pickupAt, bangla: bangla),
              ),
              if (returnAt != null)
                _TripTime(
                  icon: Icons.keyboard_return_rounded,
                  label: t('Return departure', 'ফেরার সময়'),
                  value: formatDhaka(returnAt, bangla: bangla),
                ),
              if (held || canCancel) ...[
                const Divider(),
                _TripTime(
                  icon: held
                      ? Icons.hourglass_bottom_rounded
                      : Icons.event_busy_outlined,
                  label: held
                      ? t('Hold expires', 'সংরক্ষণের মেয়াদ')
                      : t('Cancel before', 'বাতিলের শেষ সময়'),
                  value: formatDhaka(
                    held ? booking.expiresAt : booking.cancellationAt,
                    bangla: bangla,
                  ),
                ),
              ],
            ],
          ),
          if (vehicle != null) ...[
            const Divider(),
            Row(
              spacing: 12,
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(10),
                  child: Image.asset(
                    vehicle.asset,
                    width: 76,
                    height: 56,
                    fit: BoxFit.cover,
                    cacheWidth: 152,
                    frameBuilder: (_, child, frame, _) =>
                        frame == null ? vehiclePlaceholder : child,
                    errorBuilder: (_, _, _) => vehiclePlaceholder,
                  ),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 4,
                    children: [
                      Text(
                        bangla ? vehicle.bn : vehicle.en,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        '${MaterialLocalizations.of(context).formatDecimal(vehicle.seats)} ${t('passenger seats', 'যাত্রীর আসন')}',
                        style: caption,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  void _openPin(Pin pin) {
    launchUrl(
      Uri.parse(
        'https://www.openstreetmap.org/?mlat=${pin.lat}&mlon=${pin.lng}#map=16/${pin.lat}/${pin.lng}',
      ),
      mode: LaunchMode.externalApplication,
    );
  }
}

class _TripTime extends StatelessWidget {
  const _TripTime({
    required this.icon,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 10,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Icon(icon, size: 18, color: theme.colorScheme.primary),
        ),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 3,
            children: [
              Text(
                label,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              Text(
                value,
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _PaymentCard extends StatelessWidget {
  const _PaymentCard({
    super.key,
    required this.t,
    required this.bangla,
    required this.booking,
    required this.onlinePayments,
    required this.onPaid,
  });

  final Bilingual t;
  final bool bangla;
  final Booking booking;
  final bool onlinePayments;
  final VoidCallback onPaid;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final paid = parsePaisa(booking.paidPaisa) ?? BigInt.zero;
    final advance = parsePaisa(booking.advancePaisa);
    final total = parsePaisa(booking.totalPaisa);
    final upfront = advance != null && advance > paid
        ? advance - paid
        : BigInt.zero;
    final remainder = total != null && advance != null && total > advance
        ? total - advance
        : BigInt.zero;
    final advanceDue = booking.status == 'HELD' && upfront > BigInt.zero;
    final refunded = booking.refundedPaisa;

    return SectionCard(
      title: t('Payment summary', 'পেমেন্টের বিবরণ'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          if (total != null)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: scheme.primaryContainer,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 12,
                runSpacing: 4,
                children: [
                  Text(
                    t('Total fare', 'মোট ভাড়া'),
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: scheme.onPrimaryContainer,
                    ),
                  ),
                  Text(
                    formatMoney(total.toString(), bangla: bangla),
                    style: theme.textTheme.titleLarge?.copyWith(
                      color: scheme.onPrimaryContainer,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ],
              ),
            ),
          if (advanceDue)
            _amount(
              context,
              t('Advance due', 'অগ্রিম বাকি'),
              upfront.toString(),
            ),
          if (booking.paidPaisa != null)
            _amount(
              context,
              t('Advance paid', 'অগ্রিম পরিশোধিত'),
              booking.paidPaisa!,
            ),
          if (booking.isActive && total != null && advance != null)
            _amount(
              context,
              t('Balance after advance', 'অগ্রিমের পর বাকি'),
              remainder.toString(),
            ),
          if (refunded != null)
            _amount(
              context,
              t('Refunded', 'ফেরত দেওয়া হয়েছে'),
              refunded,
              color: scheme.secondary,
            ),
          if (booking.paymentReview)
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: scheme.errorContainer,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 8,
                children: [
                  Icon(
                    Icons.info_outline,
                    size: 18,
                    color: scheme.onErrorContainer,
                  ),
                  Expanded(
                    child: Text(
                      t(
                        'A payment needs review. Contact support before paying again.',
                        'একটি পেমেন্ট পর্যালোচনায় আছে। আবার পেমেন্টের আগে সহায়তায় যোগাযোগ করুন।',
                      ),
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: scheme.onErrorContainer,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          if (advanceDue && !booking.paymentReview)
            PaymentAction(
              bookingId: booking.id,
              amountPaisa: upfront.toString(),
              onlinePayments: onlinePayments,
              onPaid: onPaid,
            ),
          if (total == null &&
              !advanceDue &&
              booking.paidPaisa == null &&
              refunded == null &&
              !booking.paymentReview)
            Text(
              t(
                'Payment details are unavailable.',
                'পেমেন্টের তথ্য পাওয়া যাচ্ছে না।',
              ),
              style: theme.textTheme.bodyMedium?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
        ],
      ),
    );
  }

  Widget _amount(
    BuildContext context,
    String label,
    String value, {
    Color? color,
  }) {
    final theme = Theme.of(context);
    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 12,
      runSpacing: 4,
      children: [
        Text(
          label,
          style: theme.textTheme.bodyMedium?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        Text(
          formatMoney(value, bangla: bangla),
          style: theme.textTheme.titleSmall?.copyWith(
            color: color,
            fontWeight: FontWeight.w700,
          ),
        ),
      ],
    );
  }
}
