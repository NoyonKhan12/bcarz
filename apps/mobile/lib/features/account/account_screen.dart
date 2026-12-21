import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../i18n/t.dart';
import '../../state/session_provider.dart';
import '../../theme/brand_colors.dart';

/// Account tab: profile summary, saved-addresses / support / business /
/// about / campaign links, sign out, and the language toggle (the mobile
/// home of the web header's EN/বাংলा switch).
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = bilingual(context);
    final language = LanguageProvider.of(context);
    final setLanguage = LanguageProvider.setterOf(context);
    final session = ref.watch(sessionProvider);
    final scheme = Theme.of(context).colorScheme;
    final name = session.session?.fullName;
    final initials = (name == null || name.trim().isEmpty)
        ? 'b'
        : name.trim().split(RegExp(r'\s+')).take(2).map((part) => part[0]).join().toUpperCase();

    return Scaffold(
      appBar: AppBar(title: Text(t('Account', 'অ্যাকাউন্ট'))),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          // Profile header
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: BrandColors.headerGradient,
              borderRadius: BorderRadius.circular(20),
            ),
            child: Column(
              children: [
                CircleAvatar(
                  radius: 32,
                  backgroundColor: Colors.white24,
                  foregroundColor: Colors.white,
                  child: Text(initials, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 20)),
                ),
                const SizedBox(height: 10),
                Text(
                  session.isSignedIn ? (name ?? session.session!.phoneHint) : t('Not signed in', 'সাইন ইন করা হয়নি'),
                  style: const TextStyle(
                      color: Colors.white, fontWeight: FontWeight.w800, fontSize: 16),
                ),
                if (session.isSignedIn)
                  Text(session.session!.phoneHint,
                      style: TextStyle(color: BrandColors.headerCaption, fontSize: 13)),
              ],
            ),
          ),
          const SizedBox(height: 16),

          if (!session.isSignedIn)
            FilledButton.icon(
              onPressed: () => context.go('/sign-in?next=/account'),
              icon: const Icon(Icons.login),
              label: Text(t('Sign in', 'সাইন ইন')),
            )
          else ...[
            _LinkTile(
              icon: Icons.person_outline,
              title: t('Profile details', 'প্রোফাইলের বিবরণ'),
              subtitle: t('Edit your name and email', 'নাম ও ইমেইল পরিবর্তন করুন'),
              onTap: () => context.go('/account/profile'),
            ),
            _LinkTile(
              icon: Icons.bookmark_outline,
              title: t('Saved addresses', 'সংরক্ষিত ঠিকানা'),
              subtitle: t('Reuse them when booking', 'বুকিংয়ে আবার ব্যবহার করুন'),
              onTap: () => context.go('/account/profile'),
            ),
            _LinkTile(
              icon: Icons.support_agent,
              title: t('Contact support', 'সহায়তা'),
              subtitle: t('Send a message', 'বার্তা পাঠান'),
              onTap: () => context.go('/account/support'),
            ),
            _LinkTile(
              icon: Icons.business_center_outlined,
              title: t('Join Business', 'ব্যবসার জন্য যোগ দিন'),
              subtitle: t('Business inquiry', 'ব্যবসায়িক অনুরোধ'),
              onTap: () => context.go('/account/business'),
            ),
            _LinkTile(
              icon: Icons.info_outline,
              title: t('About bCarz', 'bCarz সম্পর্কে'),
              subtitle: t('Who we are', 'আমরা কারা'),
              onTap: () => context.go('/account/about'),
            ),
            _LinkTile(
              icon: Icons.local_offer_outlined,
              title: t('Campaign', 'ক্যাম্পেইন'),
              subtitle: t('Current offers', 'বর্তমান অফার'),
              onTap: () => context.go('/account/campaign'),
            ),
            const SizedBox(height: 8),
            // Language toggle
            Card(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                child: Row(
                  children: [
                    const Icon(Icons.translate, size: 22),
                    const SizedBox(width: 12),
                    Expanded(child: Text(t('Language', 'ভাষা'))),
                    SegmentedButton<AppLanguage>(
                      segments: [
                        ButtonSegment(value: AppLanguage.en, label: const Text('English')),
                        ButtonSegment(value: AppLanguage.bn, label: const Text('বাংলা')),
                      ],
                      selected: {language},
                      showSelectedIcon: false,
                      onSelectionChanged: (selection) => setLanguage(selection.first),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                foregroundColor: scheme.error,
                side: BorderSide(color: scheme.error),
              ),
              onPressed: () => ref.read(sessionProvider.notifier).signOut(),
              icon: const Icon(Icons.logout),
              label: Text(t('Sign out', 'সাইন আউট')),
            ),
          ],
          const SizedBox(height: 24),
          Center(
            child: Text('bCarz · Dhaka, Bangladesh',
                style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
          ),
        ],
      ),
    );
  }
}

class _LinkTile extends StatelessWidget {
  const _LinkTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Card(
        child: ListTile(
          leading: Icon(icon, color: Theme.of(context).colorScheme.primary),
          title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text(subtitle, style: const TextStyle(fontSize: 12)),
          trailing: const Icon(Icons.chevron_right),
          onTap: onTap,
        ),
      ),
    );
  }
}
