import 'package:material_ui/material_ui.dart';

class OptionTabs<T> extends StatelessWidget {
  const OptionTabs({
    super.key,
    required this.options,
    required this.selected,
    required this.onChanged,
  });

  final List<(T, String, IconData?)> options;
  final T selected;
  final ValueChanged<T>? onChanged;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Padding(
        padding: const EdgeInsets.all(4),
        child: Row(
          spacing: 4,
          children: options.map((option) {
            final (value, label, icon) = option;
            final active = selected == value;
            final foreground = active
                ? scheme.onPrimary
                : scheme.onSurfaceVariant;
            final background = active ? scheme.primary : Colors.transparent;
            return Expanded(
              child: Semantics(
                selected: active,
                inMutuallyExclusiveGroup: true,
                child: TextButton.icon(
                  onPressed: onChanged == null
                      ? null
                      : () {
                          if (!active) onChanged!(value);
                        },
                  style: TextButton.styleFrom(
                    foregroundColor: foreground,
                    backgroundColor: background,
                    disabledForegroundColor: foreground,
                    disabledBackgroundColor: background,
                    minimumSize: const Size(0, 48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 10,
                    ),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  icon: icon == null ? null : Icon(icon, size: 18),
                  label: Text(label, textAlign: TextAlign.center),
                ),
              ),
            );
          }).toList(),
        ),
      ),
    );
  }
}
