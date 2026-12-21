import 'package:material_ui/material_ui.dart';

/// The five colors used by the app theme.
abstract final class BrandColors {
  static const iguanaGreen = Color(0xFF73B682);
  static const blueGray = Color(0xFF62A8CB);
  static const deepSaffron = Color(0xFFFF9933);
  static const darkSlateGray = Color(0xFF2A4954);
  static const raisinBlack = Color(0xFF272626);

  static const headerGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [raisinBlack, darkSlateGray],
  );
  static final headerCaption = Color.lerp(Colors.white, blueGray, 0.32)!;
}
