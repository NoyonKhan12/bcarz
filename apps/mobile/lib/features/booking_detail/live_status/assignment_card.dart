import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../../i18n/t.dart';
import '../../../../models/models.dart';
import '../../../../widgets/common.dart';

class AssignmentCard extends StatelessWidget {
  const AssignmentCard({
    super.key,
    required this.assignment,
    required this.bangla,
  });

  final Assignment? assignment;
  final bool bangla;

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final driver = assignment?.driver;
    final vehicle = assignment?.vehicle;
    final driverName = bangla
        ? driver?.nameBn ?? driver?.name
        : driver?.name ?? driver?.nameBn;
    final phone = driver?.phone;
    final plate = vehicle?.plate;

    return SectionCard(
      title: t('Driver and vehicle', 'চালক ও গাড়ি'),
      child: Column(
        spacing: 10,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (driver == null && vehicle == null)
            Text(
              t(
                'Driver and vehicle details will appear once assigned.',
                'নির্ধারিত হলে এখানে চালক ও গাড়ির বিবরণ দেখা যাবে।',
              ),
              style: theme.textTheme.bodyMedium?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
          if (driver != null)
            _AssignmentRow(
              icon: Icons.person_outline_rounded,
              label: t('Driver', 'চালক'),
              title: driverName?.trim().isNotEmpty == true
                  ? driverName!
                  : t('Assigned driver', 'নির্ধারিত চালক'),
              detail: phone,
              action: phone == null
                  ? null
                  : IconButton.filledTonal(
                      tooltip: t('Call driver', 'চালককে কল করুন'),
                      icon: const Icon(Icons.call_outlined, size: 20),
                      onPressed: () => launchUrl(
                        Uri(scheme: 'tel', path: phone),
                        mode: LaunchMode.externalApplication,
                      ),
                    ),
            ),
          if (vehicle != null)
            _AssignmentRow(
              icon: Icons.directions_car_outlined,
              label: t('Vehicle', 'গাড়ি'),
              title: vehicle.model ?? t('Assigned vehicle', 'নির্ধারিত গাড়ি'),
              detail: plate,
              action: plate == null
                  ? null
                  : IconButton.filledTonal(
                      tooltip: t('Copy plate', 'নম্বর কপি করুন'),
                      icon: const Icon(Icons.copy_rounded, size: 20),
                      onPressed: () async {
                        await Clipboard.setData(ClipboardData(text: plate));
                        HapticFeedback.selectionClick();
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(
                                t('Plate copied', 'নম্বর কপি হয়েছে'),
                              ),
                            ),
                          );
                        }
                      },
                    ),
            ),
        ],
      ),
    );
  }
}

class _AssignmentRow extends StatelessWidget {
  const _AssignmentRow({
    required this.icon,
    required this.label,
    required this.title,
    required this.detail,
    required this.action,
  });

  final IconData icon;
  final String label;
  final String title;
  final String? detail;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final caption = theme.textTheme.bodySmall?.copyWith(
      color: scheme.onSurfaceVariant,
    );
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(12),
        color: scheme.surfaceContainerHighest,
      ),
      child: Row(
        spacing: 10,
        children: [
          Icon(icon, color: scheme.primary, size: 22),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 3,
              children: [
                Text(label, style: caption),
                Text(
                  title,
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                if (detail != null && detail!.isNotEmpty)
                  Text(detail!, style: caption),
              ],
            ),
          ),
          if (action != null) action!,
        ],
      ),
    );
  }
}
