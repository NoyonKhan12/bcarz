import 'package:flutter/foundation.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

class BanglaMaterialLocalizationsDelegate
    extends LocalizationsDelegate<MaterialLocalizations> {
  const BanglaMaterialLocalizationsDelegate();

  @override
  bool isSupported(Locale locale) => locale.languageCode == 'bn';

  @override
  Future<MaterialLocalizations> load(Locale locale) =>
      SynchronousFuture(_BanglaMaterialLocalizations());

  @override
  bool shouldReload(BanglaMaterialLocalizationsDelegate old) => false;
}

class _BanglaMaterialLocalizations extends MaterialLocalizationBn {
  _BanglaMaterialLocalizations()
    : super(
        fullYearFormat: DateFormat.y('bn'),
        compactDateFormat: DateFormat.yMd('bn'),
        shortDateFormat: DateFormat.yMMMd('bn'),
        mediumDateFormat: DateFormat.MMMEd('bn'),
        longDateFormat: DateFormat.yMMMMEEEEd('bn'),
        yearMonthFormat: DateFormat.yMMMM('bn'),
        shortMonthDayFormat: DateFormat.MMMd('bn'),
        decimalFormat: NumberFormat.decimalPattern('bn'),
        twoDigitZeroPaddedFormat: NumberFormat('00', 'bn'),
      );

  @override
  TimeOfDayFormat get timeOfDayFormatRaw => TimeOfDayFormat.h_colon_mm_space_a;
}
