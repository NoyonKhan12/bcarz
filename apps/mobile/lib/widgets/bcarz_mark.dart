import 'package:material_ui/material_ui.dart';

class BcarzMark extends StatelessWidget {
  const BcarzMark({super.key});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      image: true,
      label: 'bCarz',
      child: const CustomPaint(size: Size(42, 52), painter: _MarkPainter()),
    );
  }
}

class _MarkPainter extends CustomPainter {
  const _MarkPainter();

  // Outline from the approved bcarz-symbol-white.svg, with a 307×381 view box.
  static final Path _outline = Path()
    ..fillType = PathFillType.evenOdd
    ..moveTo(78.73, 343.91)
    ..cubicTo(69.66, 338.44, 62.45, 332.58, 52.50, 322.56)
    ..cubicTo(36.98, 306.96, 25.78, 288.66, 18.71, 267.35)
    ..cubicTo(11.23, 244.85, 11.50, 249.88, 11.50, 132.50)
    ..cubicTo(11.50, 27.95, 11.51, 27.48, 13.59, 23.50)
    ..cubicTo(14.74, 21.30, 17.59, 18.15, 19.92, 16.50)
    ..lineTo(24.17, 13.50)
    ..lineTo(45.79, 13.19)
    ..cubicTo(64.14, 12.93, 68.08, 13.14, 71.81, 14.57)
    ..cubicTo(77.41, 16.70, 82.51, 21.18, 85.31, 26.41)
    ..cubicTo(87.44, 30.40, 87.51, 31.53, 87.79, 70.69)
    ..lineTo(88.08, 110.89)
    ..lineTo(94.02, 107.41)
    ..cubicTo(125.15, 89.17, 165.71, 86.04, 202.50, 99.05)
    ..cubicTo(248.36, 115.26, 282.11, 154.45, 291.99, 202.97)
    ..cubicTo(294.28, 214.21, 294.62, 237.77, 292.64, 249.00)
    ..lineTo(291.50, 255.50)
    ..lineTo(273.00, 256.12)
    ..cubicTo(246.12, 257.01, 229.47, 260.06, 202.81, 268.96)
    ..cubicTo(162.86, 282.31, 113.06, 313.80, 88.40, 341.32)
    ..lineTo(83.50, 346.78)
    ..close()
    ..moveTo(156.27, 279.66)
    ..cubicTo(171.23, 274.16, 186.46, 269.21, 208.50, 262.68)
    ..cubicTo(211.94, 261.67, 212.95, 260.66, 215.69, 255.50)
    ..cubicTo(220.67, 246.13, 223.05, 237.63, 223.65, 227.07)
    ..cubicTo(224.36, 214.78, 222.42, 205.31, 216.87, 194.00)
    ..cubicTo(211.44, 182.93, 198.20, 169.31, 187.45, 163.75)
    ..cubicTo(161.87, 150.52, 132.41, 153.52, 110.00, 171.66)
    ..cubicTo(93.59, 184.94, 84.69, 203.41, 84.77, 224.00)
    ..cubicTo(84.84, 241.05, 90.01, 255.57, 100.55, 268.24)
    ..cubicTo(106.21, 275.05, 111.94, 279.55, 120.79, 284.14)
    ..cubicTo(129.10, 288.45, 134.10, 287.82, 156.27, 279.66)
    ..close()
    ..moveTo(135.25, 364.79)
    ..cubicTo(131.81, 364.26, 129.00, 363.37, 129.00, 362.80)
    ..cubicTo(129.00, 360.78, 164.78, 326.23, 176.98, 316.48)
    ..cubicTo(209.74, 290.29, 242.96, 272.05, 274.00, 263.21)
    ..cubicTo(290.49, 258.51, 290.00, 258.57, 290.00, 261.40)
    ..cubicTo(290.00, 264.92, 284.43, 280.18, 279.75, 289.49)
    ..cubicTo(259.93, 328.92, 220.81, 357.47, 177.00, 364.47)
    ..cubicTo(166.53, 366.15, 145.16, 366.31, 135.25, 364.79)
    ..close();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 307, size.height / 381);
    canvas.drawPath(_outline, Paint()..color = Colors.white);
    canvas.restore();
  }

  @override
  bool shouldRepaint(_MarkPainter oldDelegate) => false;
}
