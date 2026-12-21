import 'package:material_ui/material_ui.dart';

import '../i18n/domain_labels.dart';
import '../i18n/t.dart';
import '../models/models.dart';

class BookingRoute extends StatelessWidget {
  const BookingRoute({
    super.key,
    required this.booking,
    this.showRegions = false,
    this.onOpenPin,
  });

  final Booking booking;
  final bool showRegions;
  final ValueChanged<Pin>? onOpenPin;

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final bangla = LanguageProvider.of(context) == AppLanguage.bn;
    final scheme = Theme.of(context).colorScheme;

    return DecoratedBox(
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          spacing: 12,
          children: [
            for (final (icon, label, location, zone, mapLabel) in [
              (
                Icons.trip_origin_rounded,
                t('Pickup', 'যাত্রার স্থান'),
                booking.pickupLocation,
                booking.pickupZone,
                t('Pickup on map', 'মানচিত্রে যাত্রার স্থান'),
              ),
              (
                Icons.place_outlined,
                t('Drop-off', 'গন্তব্য'),
                booking.dropoffLocation,
                booking.destinationZone,
                t('Drop-off on map', 'মানচিত্রে গন্তব্য'),
              ),
            ])
              _Stop(
                icon: icon,
                label: label,
                address: _address(location, zone, bangla),
                region: showRegions
                    ? location?.regionName?.forLanguage(bangla)
                    : null,
                mapLabel: mapLabel,
                onMapPressed: _mapAction(location?.pin),
              ),
          ],
        ),
      ),
    );
  }

  String _address(TripLocation? location, String zone, bool bangla) {
    final address = location?.address.trim();
    return address != null && address.isNotEmpty
        ? address
        : zoneNames[zone]?.forLanguage(bangla) ?? zone;
  }

  VoidCallback? _mapAction(Pin? pin) {
    final openPin = onOpenPin;
    return openPin == null || pin == null ? null : () => openPin(pin);
  }
}

class _Stop extends StatelessWidget {
  const _Stop({
    required this.icon,
    required this.label,
    required this.address,
    required this.region,
    required this.mapLabel,
    required this.onMapPressed,
  });

  final IconData icon;
  final String label;
  final String address;
  final String? region;
  final String mapLabel;
  final VoidCallback? onMapPressed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final caption = theme.textTheme.bodySmall?.copyWith(
      color: scheme.onSurfaceVariant,
    );

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 10,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Icon(icon, color: scheme.primary, size: 18),
        ),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 3,
            children: [
              Text(label, style: caption),
              Text(
                address,
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
              if (region != null && region!.isNotEmpty && region != address)
                Text(region!, style: caption),
              if (onMapPressed != null)
                TextButton.icon(
                  onPressed: onMapPressed,
                  style: TextButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    minimumSize: const Size(0, 44),
                  ),
                  icon: const Icon(Icons.map_outlined, size: 16),
                  label: Text(mapLabel),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
