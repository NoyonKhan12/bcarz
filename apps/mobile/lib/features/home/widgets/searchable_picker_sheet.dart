import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../../../i18n/t.dart';

/// A search option in the generic picker sheet.
class PickerOption {
  const PickerOption(this.id, this.labelEn, this.labelBn, {this.pinned = false, this.subtitleEn, this.subtitleBn});
  final String id;
  final String labelEn;
  final String labelBn;
  final String? subtitleEn;
  final String? subtitleBn;

  /// "Other area" style options sort last like the web.
  final bool pinned;
}

/// Searchable bilingual option sheet (the mobile twin of RegionPicker /
/// AreaPicker): fuzzy match normalizes Latin accents, Bangla digits,
/// apostrophes and dashes; every term must match (areas) or substring
/// (regions); pinned options always stay at the bottom.
Future<String?> showSearchablePicker(
  BuildContext context, {
  required String title,
  required List<PickerOption> options,
  String? selectedId,
  String? emptyText,
}) {
  HapticFeedback.selectionClick();
  return showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (context) => _SearchablePicker(
      title: title,
      options: options,
      selectedId: selectedId,
      emptyText: emptyText,
    ),
  );
}

/// Folds accents, curly apostrophes and dashes to spaces so both scripts'
/// names match on normalized forms (mirrors region-picker.tsx).
String _normalize(String input) => input
    .toLowerCase()
    .replaceAll(RegExp('[̀-ͯ]'), '')
    .replaceAll(RegExp("['‘’]"), ' ')
    .replaceAll('-', ' ')
    .replaceAll(RegExp(r'\s+'), ' ')
    .trim();

/// Bangla digit and char fold for search: the Latin names are transliterated
/// differently across sources, so match on both scripts' normalized forms.
List<String> _terms(String query) => _normalize(query).split(' ').where((term) => term.isNotEmpty).toList();

class _SearchablePicker extends StatefulWidget {
  const _SearchablePicker({
    required this.title,
    required this.options,
    this.selectedId,
    this.emptyText,
  });

  final String title;
  final List<PickerOption> options;
  final String? selectedId;
  final String? emptyText;

  @override
  State<_SearchablePicker> createState() => _SearchablePickerState();
}

class _SearchablePickerState extends State<_SearchablePicker> {
  final TextEditingController _controller = TextEditingController();
  final FocusNode _focus = FocusNode();
  final ScrollController _scroll = ScrollController();
  List<PickerOption> _matches = const [];

  @override
  void initState() {
    super.initState();
    _controller.addListener(_search);
    _search();
    WidgetsBinding.instance.addPostFrameCallback((_) => _focus.requestFocus());
  }

  @override
  void dispose() {
    _controller.dispose();
    _focus.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _search() {
    final query = _terms(_controller.text);
    if (query.isEmpty) {
      _matches = widget.options;
      setState(() {});
      return;
    }
    final scored = <PickerOption>[];
    for (final option in widget.options) {
      final haystacks = [
        _normalize(option.labelEn),
        _normalize(option.labelBn),
        if (option.subtitleEn != null) _normalize(option.subtitleEn!),
        if (option.subtitleBn != null) _normalize(option.subtitleBn!),
      ];
      final matches = query.every((term) => haystacks.any((hay) => hay.contains(term)));
      if (matches) scored.add(option);
    }
    // Pinned options ("Other area…") sink to the bottom, like the web.
    scored.sort((a, b) {
      if (a.pinned != b.pinned) return a.pinned ? 1 : -1;
      return 0;
    });
    _matches = scored.take(100).toList();
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final scheme = Theme.of(context).colorScheme;
    final bangla = LanguageProvider.of(context) == AppLanguage.bn;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.75,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
              child: Row(
                children: [
                  Expanded(child: Text(widget.title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: TextField(
                controller: _controller,
                focusNode: _focus,
                autofocus: true,
                decoration: InputDecoration(
                  hintText: t('Search by name', 'নাম দিয়ে খুঁজুন'),
                  prefixIcon: const Icon(Icons.search),
                  isDense: true,
                ),
              ),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: _matches.isEmpty
                  ? Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        widget.emptyText ??
                            t('No matching regions. Choose an area above, then enter the address.',
                                'মিলছে এমন কোনো অঞ্চল নেই। উপরে এলাকা বেছে নিয়ে ঠিকানা লিখুন।'),
                        textAlign: TextAlign.center,
                        style: TextStyle(color: scheme.onSurfaceVariant),
                      ),
                    )
                  : ListView.builder(
                      controller: _scroll,
                      itemCount: _matches.length,
                      itemBuilder: (context, index) {
                        final option = _matches[index];
                        final selected = option.id == widget.selectedId;
                        return ListTile(
                          title: Text(bangla ? option.labelBn : option.labelEn),
                          subtitle: option.subtitleEn == null
                              ? null
                              : Text(bangla ? option.subtitleBn! : option.subtitleEn!),
                          trailing: selected ? const Icon(Icons.check_circle) : null,
                          onTap: () {
                            HapticFeedback.selectionClick();
                            Navigator.of(context).pop(option.id);
                          },
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
