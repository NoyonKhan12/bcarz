/// Phone normalization ported from apps/backend/src/domain.ts.
/// Accepts `01…`, `+8801…`, `8801…` and Bangla digits, spaces, dashes and
/// parentheses; produces `+8801[3-9]XXXXXXXX` or null.
const _banglaDigits = '০১২৩৪৫৬৭৮৯';

/// Converts Bangla (and Arabic-Indic) digits to ASCII digits.
String normalizeDigits(String input) {
  final buffer = StringBuffer();
  for (final character in input.runes) {
    final index = _banglaDigits.indexOf(String.fromCharCode(character));
    if (index >= 0) {
      buffer.write('$index');
    } else if (character >= 0x06F0 && character <= 0x06F9) {
      buffer.write(character - 0x06F0); // Extended Arabic-Indic digits.
    } else if (character >= 0x0660 && character <= 0x0669) {
      buffer.write(character - 0x0660); // Arabic-Indic digits.
    } else {
      buffer.writeCharCode(character);
    }
  }
  return buffer.toString();
}

String? normalizePhone(String input) {
  var value = normalizeDigits(input);
  value = value.replaceAll(RegExp(r'[\s\-()]'), '');
  if (value.startsWith('+8801')) {
    value = value.substring(1); // drop the '+'
  } else if (value.startsWith('8801')) {
    // already nationally prefixed (8801XXXXXXXXX)
  } else if (value.startsWith('01')) {
    value = '88$value'; // 01XXXXXXXXX -> 8801XXXXXXXXX
  } else {
    return null;
  }
  final match = RegExp(r'^8801[3-9][0-9]{8}$').firstMatch(value);
  if (match == null) return null;
  return '+$value';
}

/// Local display form of a verified BD number: 01XXXXXXXXX.
String localPhoneDisplay(String phone) =>
    phone.startsWith('+880') ? '0${phone.substring(4)}' : phone;
