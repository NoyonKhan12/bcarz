import 'package:material_ui/material_ui.dart';

import '../../../../format/dates.dart';
import '../../../../i18n/t.dart';
import '../../../../models/models.dart';

/// Booking countdowns update with the screen's live clock.
class CountdownChips extends StatelessWidget {
  const CountdownChips({
    super.key,
    required this.booking,
    required this.bangla,
  });

  final Booking booking;
  final bool bangla;

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final scheme = Theme.of(context).colorScheme;
    final now = DateTime.now().toUtc();
    final hold = booking.expiresAt.difference(now);
    final cancellation = booking.cancellationAt.difference(now);
    final pickup = booking.pickupAt.difference(now);
    final confirmed = booking.status == 'CONFIRMED';
    final chips = [
      if (booking.status == 'HELD')
        _CountdownTile(
          label: t('Hold ends in', 'সংরক্ষণ শেষ হবে'),
          value: formatCountdown(hold, bangla: bangla),
          icon: Icons.timer_outlined,
          background: hold.inSeconds < 60
              ? scheme.errorContainer
              : scheme.tertiaryContainer,
          foreground: hold.inSeconds < 60
              ? scheme.onErrorContainer
              : scheme.onTertiaryContainer,
        ),
      if (confirmed && !pickup.isNegative)
        _CountdownTile(
          label: t('Pickup in', 'যাত্রা শুরু হবে'),
          value: formatRemainingWords(pickup, bangla: bangla),
          icon: Icons.schedule_rounded,
          background: scheme.primaryContainer,
          foreground: scheme.onPrimaryContainer,
        ),
      if (confirmed && cancellation > Duration.zero)
        _CountdownTile(
          label: t('Free cancellation ends in', 'ফ্রি বাতিলকরণ শেষ হতে'),
          value: formatRemainingWords(cancellation, bangla: bangla),
          icon: Icons.event_available_outlined,
          background: scheme.secondaryContainer,
          foreground: scheme.onSecondaryContainer,
        ),
    ];

    if (chips.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 16),
      child: Wrap(spacing: 8, runSpacing: 8, children: chips),
    );
  }
}

class _CountdownTile extends StatelessWidget {
  const _CountdownTile({
    required this.label,
    required this.value,
    required this.icon,
    required this.background,
    required this.foreground,
  });

  final String label;
  final String value;
  final IconData icon;
  final Color background;
  final Color foreground;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: 8,
        children: [
          Icon(icon, size: 18, color: foreground),
          Flexible(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 3,
              children: [
                Text(label, style: text.bodySmall?.copyWith(color: foreground)),
                Text(
                  value,
                  style: text.titleMedium?.copyWith(
                    color: foreground,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
