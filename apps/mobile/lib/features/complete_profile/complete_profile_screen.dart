import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../api/api_client.dart';
import '../../i18n/error_messages.dart';
import '../../i18n/t.dart';
import '../../models/models.dart';
import '../../state/api_provider.dart';
import '../../state/session_provider.dart';

/// Collects required profile details before the customer enters the app.
class CompleteProfileScreen extends ConsumerStatefulWidget {
  const CompleteProfileScreen({super.key});

  @override
  ConsumerState<CompleteProfileScreen> createState() => _CompleteProfileScreenState();
}

class _CompleteProfileScreenState extends ConsumerState<CompleteProfileScreen> {
  late final _name = TextEditingController(text: ref.read(sessionProvider).session?.fullName);
  final TextEditingController _email = TextEditingController();
  bool _pending = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _submit(AppLanguage language) async {
    if (_pending) return;
    setState(() {
      _pending = true;
      _error = null;
    });
    try {
      final session = ref.read(sessionProvider).session;
      final controller = ref.read(sessionProvider.notifier);
      final fullName = _name.text.trim();
      final enteredEmail = _email.text.trim();
      final languageCode = language == AppLanguage.bn ? 'bn' : 'en';
      final client = await ref.read(apiClientProvider.future);
      if (session?.profileRequired == false) {
        final email = enteredEmail.isNotEmpty ? enteredEmail : CustomerProfile.fromJson(
          await client.get('auth/profile') as Map<String, dynamic>,
        ).email;
        await client.patch('auth/profile', {'fullName': fullName, 'email': email ?? '', 'language': languageCode});
      } else {
        await client.post('auth/profile', body: {
          'fullName': fullName,
          if (enteredEmail.isNotEmpty) 'email': enteredEmail,
          'language': languageCode,
        });
      }
      await controller.refresh();
      if (mounted && ref.read(sessionProvider).needsProfile) {
        setState(() => _error = 'REQUEST_FAILED');
      }
    } on ApiError catch (error) {
      if (!mounted) return;
      if (error.status == 401) {
        ref.read(sessionProvider.notifier).handleUnauthorized();
        return;
      }
      setState(() => _error = error.code);
    } catch (_) {
      if (mounted) setState(() => _error = 'REQUEST_FAILED');
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final language = LanguageProvider.of(context);
    final session = ref.watch(sessionProvider);
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        actions: [
          TextButton(
            onPressed: _pending ? null : () => ref.read(sessionProvider.notifier).signOut(),
            child: Text(t('Sign out', 'সাইন আউট')),
          ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  t('Complete your profile', 'আপনার প্রোফাইল সম্পূর্ণ করুন'),
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 8),
                Text(
                  t('Add your name before you book your first ride.', 'প্রথম গাড়ি বুক করার আগে আপনার নাম যোগ করুন।'),
                  textAlign: TextAlign.center,
                  style: TextStyle(color: scheme.onSurfaceVariant),
                ),
                const SizedBox(height: 20),
                if (session.session != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 16),
                    child: Text(
                      '${t('Verified mobile number', 'যাচাইকৃত মোবাইল নম্বর')}: ${session.session!.phoneHint}',
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                TextField(
                  key: const Key('full-name-field'),
                  controller: _name,
                  maxLength: 100,
                  decoration: InputDecoration(
                    labelText: t('Full name', 'পুরো নাম'),
                    counterText: '',
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _email,
                  keyboardType: TextInputType.emailAddress,
                  maxLength: 254,
                  decoration: InputDecoration(
                    labelText: t('Email (optional)', 'ইমেইল (ঐচ্ছিক)'),
                    counterText: '',
                  ),
                ),
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: _pending ? null : () => _submit(language),
                  child: Text(_pending
                      ? t('Please wait…', 'অপেক্ষা করুন…')
                      : t('Save profile and continue', 'প্রোফাইল সংরক্ষণ করে এগিয়ে যান')),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    messageForLanguage(_error!, language),
                    textAlign: TextAlign.center,
                    style: TextStyle(color: scheme.error, fontSize: 13),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
