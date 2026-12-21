import 'package:intl/intl.dart';

/// Bangladesh is fixed UTC+06 (no DST). Dhaka local instants are built with
/// this constant so date+time pickers map to the exact quote `at` format the
/// backend round-trip check requires (`YYYY-MM-DDTHH:MM:SS.SSSZ`).
const dhakaOffset = Duration(hours: 6);

DateTime get nowUtc => DateTime.now().toUtc();

DateTime get nowDhaka => nowUtc.add(dhakaOffset);

/// Builds the ISO instant the backend requires: local Dhaka date + time
/// interpreted at +06:00, emitted in UTC with millisecond precision.
/// `DateTime.parse('2026-12-12T10:30:00+06:00').toUtc().toIso8601String()`
/// yields `2026-12-12T04:30:00.000Z` — exactly the round-trip format.
String? quoteInstant(String? date, String? time) {
  if (date == null || time == null) return null;
  if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(date)) return null;
  final match = RegExp(r'^(\d{2}):(\d{2})$').firstMatch(time);
  if (match == null) return null;
  final hour = int.parse(match.group(1)!);
  final minute = int.parse(match.group(2)!);
  // Reject invalid clock times before DateTime.parse rolls them over
  // (e.g. "25:99" would otherwise become the next day).
  if (hour > 23 || minute > 59) return null;
  final local = DateTime.parse('${date}T$time:00+06:00');
  final instant = local.toUtc();
  return instant.isAfter(nowUtc) ? instant.toIso8601String() : null;
}

/// Today's date (YYYY-MM-DD) in Dhaka time, for date picker minimums.
String dhakaToday() {
  final now = nowDhaka;
  return '${now.year.toString().padLeft(4, '0')}-'
      '${now.month.toString().padLeft(2, '0')}-'
      '${now.day.toString().padLeft(2, '0')}';
}

/// Medium date + short time in Dhaka time, like the web's formatTime().
String formatDhaka(DateTime instant, {required bool bangla}) {
  final local = instant.toUtc().add(dhakaOffset);
  final locale = bangla ? 'bn_BD' : 'en_BD';
  final date = DateFormat.yMMMd(locale).format(local);
  return '$date, ${formatDhakaTime(instant, bangla: bangla)}';
}

/// Time-only label in Dhaka time (used by countdowns and timelines).
String formatDhakaTime(DateTime instant, {required bool bangla}) {
  final local = instant.toUtc().add(dhakaOffset);
  return DateFormat('h:mm a', bangla ? 'bn_BD' : 'en_BD').format(local);
}

/// Short duration label for countdown chips: mm:ss under an hour,
/// h:mm otherwise. Locale digits apply.
String formatCountdown(Duration remaining, {required bool bangla}) {
  final locale = bangla ? 'bn_BD' : 'en_BD';
  if (remaining.isNegative) return '00:00';
  final hours = remaining.inHours;
  final minutes = remaining.inMinutes % 60;
  final seconds = remaining.inSeconds % 60;
  final format = NumberFormat('00', locale);
  if (hours > 0) {
    final hoursFormat = NumberFormat.decimalPattern(locale);
    return '${hoursFormat.format(hours)}:${format.format(minutes)}';
  }
  return '${format.format(minutes)}:${format.format(seconds)}';
}

/// Human range like "in 2h 15m" / "Starts in 2h 15m" for pickup countdown.
String formatRemainingWords(Duration remaining, {required bool bangla}) {
  final locale = bangla ? 'bn_BD' : 'en_BD';
  if (remaining.isNegative) return bangla ? 'শুরু হয়েছে' : 'Started';
  final days = remaining.inDays;
  final hours = remaining.inHours % 24;
  final minutes = remaining.inMinutes % 60;
  final format = NumberFormat.decimalPattern(locale);
  final parts = <String>[];
  if (days > 0) parts.add('${format.format(days)}${bangla ? ' দিন' : 'd'}');
  if (hours > 0) parts.add('${format.format(hours)}${bangla ? ' ঘণ্টা' : 'h'}');
  if (minutes > 0 && days == 0) parts.add('${format.format(minutes)}${bangla ? ' মিনিট' : 'm'}');
  if (parts.isEmpty) parts.add(bangla ? 'এখনই' : 'now');
  return bangla ? parts.join(' ') : parts.join(' ');
}
