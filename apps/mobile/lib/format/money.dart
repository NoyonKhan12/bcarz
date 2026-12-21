import 'package:intl/intl.dart';

/// Formats integer paisa strings as BDT with exactly 2 fraction digits.
/// Mirrors the web money() helper output (`৳4,500.00`), with Bangla digits
/// in the bn locale (৳৪,৫০০.০০). Amounts are handled as int (paisa fits
/// int64 for any realistic fare).
String formatMoney(String paisa, {required bool bangla}) {
  final locale = bangla ? 'bn_BD' : 'en_BD';
  final value = BigInt.parse(paisa);
  final whole = (value ~/ BigInt.from(100)).toInt();
  final remainder = (value % BigInt.from(100)).toInt();
  final grouping = NumberFormat.decimalPattern(locale);
  final fraction = NumberFormat('00', locale).format(remainder);
  return '৳${grouping.format(whole)}.$fraction';
}

/// Parses a paisa string safely; null when absent/invalid.
BigInt? parsePaisa(String? paisa) {
  if (paisa == null || paisa.isEmpty) return null;
  try {
    return BigInt.parse(paisa);
  } catch (_) {
    return null;
  }
}

/// Whole-amount (taka) label without fraction, used in compact chips.
String formatTaka(String paisa, {required bool bangla}) {
  final whole = (BigInt.parse(paisa) ~/ BigInt.from(100)).toInt();
  final format = NumberFormat.decimalPattern(bangla ? 'bn_BD' : 'en_BD');
  return '৳${format.format(whole)}';
}
