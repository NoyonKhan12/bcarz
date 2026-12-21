import 'package:material_ui/material_ui.dart';

import '../../../../i18n/t.dart';
import '../../../../models/models.dart';

/// Vertical trip timeline (app-exclusive). Steps: Booked -> Advance
/// payment -> Confirmed (driver & vehicle) -> In progress -> Completed.
/// The booking overview keeps the milestones available on demand.
class StatusTimeline extends StatelessWidget {
  const StatusTimeline({super.key, required this.booking});
  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final scheme = Theme.of(context).colorScheme;

    final terminalMessage = switch (booking.status) {
      'NO_SHOW' => t('The trip did not take place.', 'যাত্রাটি হয়নি।'),
      'EXPIRED' => t(
        'The reservation expired without payment.',
        'পেমেন্ট ছাড়া সংরক্ষণের মেয়াদ শেষ হয়েছে।',
      ),
      'CANCELLED' => t(
        'This booking was cancelled.',
        'এই বুকিংটি বাতিল করা হয়েছে।',
      ),
      _ => null,
    };
    if (terminalMessage != null) {
      return Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: scheme.errorContainer,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          spacing: 10,
          children: [
            Icon(
              Icons.event_busy_outlined,
              color: scheme.onErrorContainer,
              size: 20,
            ),
            Expanded(
              child: Text(
                terminalMessage,
                style: TextStyle(color: scheme.onErrorContainer),
              ),
            ),
          ],
        ),
      );
    }

    final paid = booking.paidPaisa != null;
    final held = booking.status == 'HELD';
    final completed = booking.status == 'COMPLETED';
    final started = booking.status == 'IN_PROGRESS' || completed;
    final steps = <_Step>[
      _Step(
        title: t('Booked', 'বুকিং হয়েছে'),
        detail: t('Reservation created', 'সংরক্ষণ তৈরি হয়েছে'),
        done: true,
      ),
      _Step(
        title: t('Advance payment', 'অগ্রিম পেমেন্ট'),
        detail: paid
            ? t('Advance verified', 'অগ্রিম যাচাই হয়েছে')
            : held
            ? t('Awaiting payment', 'পেমেন্টের অপেক্ষায়')
            : t('Payment step complete', 'পেমেন্টের ধাপ সম্পন্ন'),
        done: !held || paid,
      ),
      _Step(
        title: t('Confirmed', 'নিশ্চিত'),
        detail: held
            ? null
            : t('Your booking is confirmed', 'আপনার বুকিং নিশ্চিত হয়েছে'),
        done: booking.status == 'CONFIRMED' || started,
        active: booking.status == 'CONFIRMED',
      ),
      _Step(
        title: t('In progress', 'চলমান'),
        detail: started ? t('Pickup started', 'যাত্রা শুরু হয়েছে') : null,
        done: started,
        active: booking.status == 'IN_PROGRESS',
      ),
      _Step(
        title: t('Completed', 'সম্পন্ন'),
        detail: completed ? t('Trip finished', 'যাত্রা সম্পন্ন') : null,
        done: completed,
        last: true,
      ),
    ];

    return ExpansionTile(
      shape: const Border(),
      collapsedShape: const Border(),
      tilePadding: EdgeInsets.zero,
      childrenPadding: const EdgeInsets.only(top: 8, bottom: 4),
      leading: Icon(Icons.timeline_rounded, color: scheme.primary),
      title: Text(
        t('Trip timeline', 'যাত্রার ধাপ'),
        style: Theme.of(context).textTheme.titleSmall
            ?.copyWith(fontWeight: FontWeight.w700),
      ),
      children: [
        for (final step in steps) _StepRow(step: step, isLast: step.last),
      ],
    );
  }
}

class _Step {
  const _Step({
    required this.title,
    required this.detail,
    required this.done,
    this.active = false,
    this.last = false,
  });
  final String title;
  final String? detail;
  final bool done;
  final bool active;
  final bool last;
}

class _StepRow extends StatelessWidget {
  const _StepRow({required this.step, required this.isLast});
  final _Step step;
  final bool isLast;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final color = step.done || step.active ? scheme.primary : scheme.outline;
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Column(
            children: [
              Container(
                width: 22,
                height: 22,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: step.done ? color : null,
                  border: step.done ? null : Border.all(color: color, width: 2),
                ),
                child: step.done
                    ? Icon(Icons.check, size: 14, color: scheme.onPrimary)
                    : step.active
                    ? const _LiveDot()
                    : null,
              ),
              if (!isLast)
                Expanded(
                  child: Container(
                    width: 2,
                    margin: const EdgeInsets.symmetric(vertical: 2),
                    color: step.done ? color : scheme.outline,
                  ),
                ),
            ],
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: isLast ? 0 : 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    step.title,
                    style: TextStyle(
                      fontWeight: step.done || step.active
                          ? FontWeight.w800
                          : FontWeight.w600,
                      color: step.done || step.active
                          ? scheme.onSurface
                          : scheme.onSurfaceVariant,
                    ),
                  ),
                  if (step.detail case final detail?)
                    Text(
                      detail,
                      style: TextStyle(
                        fontSize: 12,
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Pulsing "live" indicator dot.
class _LiveDot extends StatefulWidget {
  const _LiveDot();

  @override
  State<_LiveDot> createState() => _LiveDotState();
}

class _LiveDotState extends State<_LiveDot>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1200),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: Tween(
        begin: 0.35,
        end: 1.0,
      ).animate(CurvedAnimation(parent: _controller, curve: Curves.easeInOut)),
      child: Container(
        width: 10,
        height: 10,
        margin: const EdgeInsets.all(6),
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.primary,
          shape: BoxShape.circle,
        ),
      ),
    );
  }
}
