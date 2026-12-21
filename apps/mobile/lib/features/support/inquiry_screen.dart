import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:uuid/uuid.dart';

import '../../api/api_client.dart';
import '../../i18n/error_messages.dart';
import '../../i18n/t.dart';
import '../../state/api_provider.dart';
import '../../state/session_provider.dart';

/// Support ("Contact Us") and business ("Join Business") inquiry forms.
/// Mirrors information-page.tsx: kind support|business, organization
/// required for business, subject 2-120, message 10-2000, idempotent
/// requestKey (uuid v4 regenerated only when the payload changes).
class InquiryScreen extends ConsumerStatefulWidget {
  const InquiryScreen({super.key, required this.kind});
  final String kind;

  @override
  ConsumerState<InquiryScreen> createState() => _InquiryScreenState();
}

class _InquiryScreenState extends ConsumerState<InquiryScreen> {
  final TextEditingController _subject = TextEditingController();
  final TextEditingController _organization = TextEditingController();
  final TextEditingController _message = TextEditingController();
  String? _reference;
  String? _error;
  bool _pending = false;
  String? _requestKey;
  String? _requestPayload;

  bool get _business => widget.kind == 'business';

  @override
  void dispose() {
    _subject.dispose();
    _organization.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_pending) return;
    final body = <String, dynamic>{
      'kind': _business ? 'business' : 'support',
      'subject': _subject.text.trim(),
      if (_business) 'organization': _organization.text.trim(),
      'message': _message.text.trim(),
    };
    final payload = body.toString();
    if (_requestPayload != payload || _requestKey == null) {
      _requestKey = const Uuid().v4();
      _requestPayload = payload;
    }
    setState(() {
      _pending = true;
      _error = null;
    });
    try {
      final client = await ref.read(apiClientProvider.future);
      final result = await client.post('customer-inquiries', body: {...body, 'requestKey': _requestKey})
          as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _reference = result['id'] as String;
        _requestKey = null;
        _subject.clear();
        _organization.clear();
        _message.clear();
      });
    } on ApiError catch (error) {
      if (!mounted) return;
      if (error.status == 401) {
        ref.read(sessionProvider.notifier).handleUnauthorized();
        context.go('/sign-in?next=/account/${_business ? 'business' : 'support'}');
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
      appBar: AppBar(title: Text(_business ? t('Join Business', 'ব্যবসার জন্য যোগ দিন') : t('Contact Us', 'যোগাযোগ'))),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _business ? t('Business inquiry', 'ব্যবসায়িক অনুরোধ') : t('Send a message', 'বার্তা পাঠান'),
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    _business
                        ? t('Tell us about the rides your business needs, from client pickups to transport for your team.',
                            'ক্লায়েন্টকে নিয়ে আসা থেকে শুরু করে আপনার দলের যাতায়াতের ব্যবস্থা পর্যন্ত, আপনার ব্যবসার গাড়ির চাহিদা আমাদের জানান।')
                        : t('Need help with a trip? Send a message and include your booking ID if you have one.',
                            'ভ্রমণ নিয়ে সাহায্য চান? আমাদের বার্তা দিন। বুকিং আইডি থাকলে সেটিও লিখুন।'),
                    style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
                  ),
                  const SizedBox(height: 12),
                  if (session.status == SessionStatus.signedOut)
                    FilledButton.icon(
                      onPressed: () =>
                          context.go('/sign-in?next=/account/${_business ? 'business' : 'support'}'),
                      icon: const Icon(Icons.login),
                      label: Text(t('Sign in to send your request', 'অনুরোধ পাঠাতে সাইন ইন করুন')),
                    )
                  else ...[
                    if (_business) ...[
                      TextField(
                        controller: _organization,
                        maxLength: 120,
                        decoration: InputDecoration(
                          labelText: t('Organization', 'প্রতিষ্ঠান'),
                          counterText: '',
                        ),
                      ),
                      const SizedBox(height: 8),
                    ],
                    TextField(
                      controller: _subject,
                      maxLength: 120,
                      decoration: InputDecoration(
                        labelText: t('Subject', 'বিষয়'),
                        counterText: '',
                      ),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _message,
                      maxLength: 2000,
                      maxLines: 5,
                      decoration: InputDecoration(
                        labelText: t('Message', 'বার্তা'),
                        counterText: '',
                        alignLabelWithHint: true,
                      ),
                    ),
                    const SizedBox(height: 12),
                    FilledButton(
                      onPressed: _pending ? null : _send,
                      child: Text(_pending ? t('Sending…', 'পাঠানো হচ্ছে…') : t('Send request', 'অনুরোধ পাঠান')),
                    ),
                  ],
                ],
              ),
            ),
          ),
          if (_reference != null)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(
                '${t('Request received.', 'অনুরোধ গ্রহণ করা হয়েছে।')} $_reference',
                style: TextStyle(color: scheme.secondary, fontWeight: FontWeight.w700),
              ),
            ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(
                messageForLanguage(_error!, language),
                style: TextStyle(color: scheme.error, fontSize: 13),
              ),
            ),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(_business ? t('What to include', 'যা জানাবেন') : t('Manage an existing ride', 'আগের যাত্রা দেখুন'),
                      style: const TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text(
                    _business
                        ? t('Share your usual routes, passenger counts, and whether the rides are one-off or recurring.',
                            'আপনার নিয়মিত রুট, যাত্রী সংখ্যা এবং যাত্রাগুলো একবারের নাকি নিয়মিত, তা জানান।')
                        : t('Look up your booking ID, trip details, and status in your account.',
                            'আপনার অ্যাকাউন্টে বুকিং আইডি, যাত্রার বিবরণ ও অবস্থা দেখুন।'),
                    style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
                  ),
                  if (!_business)
                    TextButton(
                      onPressed: () => context.go('/bookings'),
                      child: Text(t('My bookings', 'আমার বুকিং')),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
