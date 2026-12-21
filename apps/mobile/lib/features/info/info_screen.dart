import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';

import '../../i18n/t.dart';
import '../../theme/brand_colors.dart';

/// Static information pages (About Us / Campaign) with the ride-option
/// deep links, mirroring the web information pages.
class InfoScreen extends StatelessWidget {
  const InfoScreen({super.key, required this.section});
  final String section;

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final scheme = Theme.of(context).colorScheme;
    final about = section == 'about-us';

    final (title, description) = about
        ? (
            t('About bCarz', 'bCarz সম্পর্কে'),
            t('Book a car with a driver for airport pickups, city errands, and trips beyond Dhaka.',
                'বিমানবন্দর, শহরের ভেতরে এবং ঢাকার বাইরে যাত্রার জন্য চালকসহ গাড়ি বুক করুন।')
          )
        : (
            t('Campaign', 'ক্যাম্পেইন'),
            t('Find current bCarz offers and explore popular ways to book a ride.',
                'bCarz-এর বর্তমান অফার দেখুন এবং জনপ্রিয় যাত্রার ধরন বেছে নিন।')
          );

    final popular = [
      (
        t('Airport transfer', 'বিমানবন্দর ট্রান্সফার'),
        t('Rides to and from Dhaka airport', 'ঢাকা বিমানবন্দর থেকে বা বিমানবন্দরে যাত্রা')
      ),
      (
        t('City package', 'সিটি প্যাকেজ'),
        t('Travel around Dhaka', 'ঢাকার ভেতরে যাত্রা')
      ),
      (
        t('Round trip', 'যাওয়া-আসা'),
        t('Book the outward and return legs together', 'যাওয়া ও ফেরার যাত্রা একসঙ্গে বুক করুন')
      ),
    ];

    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: BrandColors.headerGradient,
              borderRadius: BorderRadius.circular(20),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title,
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 20)),
                const SizedBox(height: 8),
                Text(description, style: TextStyle(color: BrandColors.headerCaption, fontSize: 14)),
                if (about)
                  Padding(
                    padding: const EdgeInsets.only(top: 16),
                    child: FilledButton.icon(
                      onPressed: () => context.go('/'),
                      icon: const Icon(Icons.directions_car),
                      label: Text(t('Book a ride', 'গাড়ি বুক করুন')),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (!about)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(t('Current offers', 'বর্তমান অফার'), style: const TextStyle(fontWeight: FontWeight.w800)),
                    const SizedBox(height: 6),
                    Text(t('There are no active campaigns right now.', 'এই মুহূর্তে কোনো ক্যাম্পেইন চলছে না।'),
                        style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 13)),
                  ],
                ),
              ),
            ),
          const SizedBox(height: 8),
          Text(
            about
                ? t('Choose the trip that fits your plans', 'আপনার পরিকল্পনার জন্য যাত্রা বেছে নিন')
                : t('Popular ways to book', 'জনপ্রিয় যাত্রার ধরন'),
            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
          ),
          const SizedBox(height: 8),
          for (final (rideTitle, rideDetail) in popular)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Card(
                child: ListTile(
                  title: Text(rideTitle, style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text(rideDetail, style: const TextStyle(fontSize: 12)),
                  trailing: const Icon(Icons.arrow_forward, size: 18),
                  onTap: () => context.go('/'),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
