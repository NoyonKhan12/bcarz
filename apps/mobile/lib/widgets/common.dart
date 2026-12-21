import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../i18n/domain_labels.dart';
import '../i18n/t.dart';

/// Pulse-animated skeleton box used while lists/catalogs load.
class Skeleton extends StatefulWidget {
  const Skeleton({super.key, this.width, this.height = 16, this.radius = 8});
  final double? width;
  final double height;
  final double radius;

  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton> with SingleTickerProviderStateMixin {
  late final AnimationController controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
  )..repeat(reverse: true);

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return FadeTransition(
      opacity: Tween(begin: 0.55, end: 1.0).animate(
        CurvedAnimation(parent: controller, curve: Curves.easeInOut),
      ),
      child: Container(
        width: widget.width,
        height: widget.height,
        decoration: BoxDecoration(
          color: scheme.surfaceContainerHighest,
          borderRadius: BorderRadius.circular(widget.radius),
        ),
      ),
    );
  }
}

/// Status pill with the web's color language (amber hold, green active,
/// red cancelled, neutral terminal).
class StatusPill extends StatelessWidget {
  const StatusPill(this.status, {super.key, this.compact = false});
  final String status;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final language = LanguageProvider.of(context);
    final scheme = Theme.of(context).colorScheme;
    final label = statusNames[status];
    final text = label == null
        ? status
        : language == AppLanguage.bn
            ? label.bn
            : label.en;

    Color background;
    Color foreground;
    IconData? icon;
    switch (status) {
      case 'HELD':
        background = scheme.tertiaryContainer;
        foreground = scheme.onTertiaryContainer;
        icon = Icons.schedule;
      case 'CONFIRMED':
      case 'IN_PROGRESS':
        background = scheme.secondaryContainer;
        foreground = scheme.onSecondaryContainer;
        icon = Icons.check_circle_outline;
      case 'COMPLETED':
        background = scheme.surfaceContainerHighest;
        foreground = scheme.onSurfaceVariant;
        icon = Icons.task_alt;
      case 'CANCELLED':
      case 'NO_SHOW':
        background = scheme.errorContainer;
        foreground = scheme.onErrorContainer;
        icon = Icons.cancel_outlined;
      case 'EXPIRED':
        background = scheme.surfaceContainerHighest;
        foreground = scheme.onSurfaceVariant;
        icon = Icons.timer_off_outlined;
      default:
        background = scheme.surfaceContainerHighest;
        foreground = scheme.onSurfaceVariant;
    }
    return Container(
      padding: EdgeInsets.symmetric(horizontal: compact ? 8 : 12, vertical: compact ? 4 : 6),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: compact ? 13 : 15, color: foreground),
            const SizedBox(width: 4),
          ],
          Text(
            text,
            style: TextStyle(
              color: foreground,
              fontSize: compact ? 11 : 13,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

/// Booking ID chip with copy action, ported from booking-id.tsx.
class BookingIdChip extends StatefulWidget {
  const BookingIdChip({super.key, required this.bookingCode, this.error = false});
  final String bookingCode;
  final bool error;

  @override
  State<BookingIdChip> createState() => _BookingIdChipState();
}

class _BookingIdChipState extends State<BookingIdChip> {
  String? _status;

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: widget.error
            ? scheme.errorContainer
            : scheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Wrap(
        spacing: 12,
        runSpacing: 4,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                t('Booking ID', 'বুকিং আইডি'),
                style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: widget.error ? scheme.onErrorContainer : scheme.onSurfaceVariant),
              ),
              SelectableText(
                widget.bookingCode,
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: widget.error ? scheme.onErrorContainer : scheme.onSurface),
              ),
            ],
          ),
          TextButton.icon(
            onPressed: _copy,
            style: widget.error ? TextButton.styleFrom(foregroundColor: scheme.onErrorContainer) : null,
            icon: Icon(
              _status == 'copied' ? Icons.check : Icons.copy,
              size: 16,
            ),
            label: Text(
              _status == 'copied'
                  ? t('Copied', 'কপি হয়েছে')
                  : t('Copy ID', 'আইডি কপি করুন'),
              style: const TextStyle(fontSize: 12),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _copy() async {
    final t = bilingual(context);
    try {
      await Clipboard.setData(ClipboardData(text: widget.bookingCode));
      if (!mounted) return;
      HapticFeedback.selectionClick();
      setState(() => _status = 'copied');
    } catch (_) {
      if (!mounted) return;
      setState(() => _status = 'failed');
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(t('Select the ID to copy it manually.', 'আইডিটি নির্বাচন করে কপি করুন।'))),
      );
    }
  }
}

/// Retryable error block used by async screens.
class ErrorView extends StatelessWidget {
  const ErrorView({super.key, required this.message, this.onRetry, this.actionLabel});
  final String message;
  final VoidCallback? onRetry;
  final String? actionLabel;

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        children: [
          const SizedBox(height: 8),
          Icon(Icons.error_outline, size: 36, color: Theme.of(context).colorScheme.error),
          const SizedBox(height: 12),
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 12),
          if (onRetry != null)
            FilledButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh),
              label: Text(actionLabel ?? t('Try again', 'আবার চেষ্টা করুন')),
            ),
        ],
      ),
    );
  }
}

/// Empty state with optional CTA.
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.message, this.action});
  final String message;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        children: [
          const SizedBox(height: 16),
          Icon(Icons.event_busy, size: 40, color: Theme.of(context).colorScheme.onSurfaceVariant),
          const SizedBox(height: 12),
          Text(message, textAlign: TextAlign.center),
          if (action != null) ...[const SizedBox(height: 16), action!],
        ],
      ),
    );
  }
}

/// Sections card container with a consistent header.
class SectionCard extends StatelessWidget {
  const SectionCard({super.key, required this.title, required this.child, this.trailing});
  final String title;
  final Widget child;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
                ),
                if (trailing != null) trailing!,
              ],
            ),
            const SizedBox(height: 12),
            child,
          ],
        ),
      ),
    );
  }
}
