import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../api/api_client.dart';
import '../../i18n/error_messages.dart';
import '../../i18n/t.dart';
import '../../models/models.dart';
import '../../state/api_provider.dart';
import '../../state/catalog_providers.dart';
import '../../state/session_provider.dart';
import '../../theme/brand_colors.dart';
import '../../widgets/common.dart';
import '../map/trip_map_sheet.dart';

/// Profile details + saved addresses (web /profile parity): gradient
/// header with initials avatar, name/email edit via PATCH, and the saved
/// address CRUD with optional map pin on the bangladesh zone.
class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key});

  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  CustomerProfile? _profile;
  bool _editing = false;
  bool _pending = false;
  String? _error;
  bool _saved = false;
  String? _profileError;

  final TextEditingController _name = TextEditingController();
  final TextEditingController _email = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final client = await ref.read(apiClientProvider.future);
      final json = await client.get('auth/profile') as Map<String, dynamic>;
      if (!mounted) return;
      final profile = CustomerProfile.fromJson(json);
      setState(() {
        _profile = profile;
        _name.text = profile.fullName ?? '';
        _email.text = profile.email ?? '';
      });
    } on ApiError catch (error) {
      if (!mounted) return;
      if (error.status == 401) {
        ref.read(sessionProvider.notifier).handleUnauthorized();
        context.go('/sign-in?next=/account/profile');
      } else if (error.status == 403) {
        context.go('/complete-profile?next=/account/profile');
      } else {
        setState(() => _profileError = error.code);
      }
    } catch (_) {
      if (mounted) setState(() => _profileError = 'REQUEST_FAILED');
    }
  }

  Future<void> _save() async {
    if (_pending) return;
    final language = LanguageProvider.of(context);
    setState(() {
      _pending = true;
      _error = null;
    });
    try {
      final client = await ref.read(apiClientProvider.future);
      final json = await client.patch('auth/profile', {
        'fullName': _name.text.trim(),
        if (_email.text.trim().isNotEmpty) 'email': _email.text.trim(),
        'language': language == AppLanguage.bn ? 'bn' : 'en',
      }) as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _profile = CustomerProfile.fromJson(json);
        _editing = false;
        _saved = true;
      });
      ref.read(sessionProvider.notifier).refresh();
    } on ApiError catch (error) {
      if (!mounted) return;
      if (error.status == 401) {
        ref.read(sessionProvider.notifier).handleUnauthorized();
        context.go('/sign-in?next=/account/profile');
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
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: Text(t('Profile details', 'প্রোফাইলের বিবরণ'))),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          if (_profile == null && _profileError == null)
            const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
          else if (_profileError != null)
            ErrorView(
              message: messageForLanguage(_profileError!, language),
              onRetry: _load,
            )
          else if (_profile != null) ...[
            // Profile card
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: BrandColors.headerGradient,
                borderRadius: BorderRadius.circular(20),
              ),
              child: Column(
                children: [
                  CircleAvatar(
                    radius: 34,
                    backgroundColor: Colors.white24,
                    foregroundColor: Colors.white,
                    child: Text(
                      (_profile!.fullName ?? '').trim().isEmpty
                          ? 'b'
                          : _profile!.fullName!.trim().split(RegExp(r'\s+')).take(2).map((part) => part[0]).join().toUpperCase(),
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 22),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    _profile!.fullName ?? t('Your account', 'আপনার অ্যাকাউন্ট'),
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 16),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: _editing
                    ? Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          TextField(
                            controller: _name,
                            maxLength: 100,
                            decoration: InputDecoration(
                              labelText: t('Full name', 'পুরো নাম'),
                              counterText: '',
                            ),
                          ),
                          const SizedBox(height: 8),
                          TextField(
                            controller: _email,
                            keyboardType: TextInputType.emailAddress,
                            maxLength: 254,
                            decoration: InputDecoration(
                              labelText: t('Email (optional)', 'ইমেইল (ঐচ্ছিক)'),
                              counterText: '',
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            '${t('Verified mobile number', 'যাচাইকৃত মোবাইল নম্বর')}: ${_profile!.phone}',
                            style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
                          ),
                          const SizedBox(height: 12),
                          Row(
                            children: [
                              Expanded(
                                child: FilledButton(
                                  onPressed: _pending ? null : _save,
                                  child: Text(_pending ? t('Saving…', 'সংরক্ষণ হচ্ছে…') : t('Save changes', 'পরিবর্তন সংরক্ষণ করুন')),
                                ),
                              ),
                              const SizedBox(width: 8),
                              TextButton(
                                onPressed: _pending
                                    ? null
                                    : () => setState(() {
                                          _editing = false;
                                          _error = null;
                                        }),
                                child: Text(t('Cancel', 'বাতিল করুন')),
                              ),
                            ],
                          ),
                        ],
                      )
                    : Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('${t('Mobile number', 'মোবাইল নম্বর')}:',
                                        style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant)),
                                    Row(
                                      children: [
                                        Text(_profile!.phone, style: const TextStyle(fontWeight: FontWeight.w700)),
                                        const SizedBox(width: 8),
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                          decoration: BoxDecoration(
                                            color: scheme.secondaryContainer,
                                            borderRadius: BorderRadius.circular(999),
                                          ),
                                          child: Text(
                                            t('Verified', 'যাচাইকৃত'),
                                            style: TextStyle(fontSize: 11, color: scheme.onSecondaryContainer),
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 10),
                                    Text('${t('Email', 'ইমেইল')}:',
                                        style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant)),
                                    Text(_profile!.email ?? t('Not provided', 'দেওয়া হয়নি'),
                                        style: const TextStyle(fontWeight: FontWeight.w700)),
                                  ],
                                ),
                              ),
                              TextButton.icon(
                                onPressed: () => setState(() => _editing = true),
                                icon: const Icon(Icons.edit_outlined, size: 18),
                                label: Text(t('Edit profile', 'প্রোফাইল সম্পাদনা করুন')),
                              ),
                            ],
                          ),
                        ],
                      ),
              ),
            ),
            if (_saved)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(t('Profile updated.', 'প্রোফাইল আপডেট হয়েছে।'),
                    style: TextStyle(color: scheme.secondary, fontWeight: FontWeight.w700)),
              ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(messageForLanguage(_error!, language),
                    style: TextStyle(color: scheme.error, fontSize: 13)),
              ),
            const SizedBox(height: 20),
            _SavedAddressesSection(t: t, language: language),
          ],
        ],
      ),
    );
  }
}

/// Saved address CRUD with optional map location, ported from
/// saved-addresses.tsx: max 20, unique labels, 3-120 char addresses.
class _SavedAddressesSection extends ConsumerStatefulWidget {
  const _SavedAddressesSection({required this.t, required this.language});
  final Bilingual t;
  final AppLanguage language;

  @override
  ConsumerState<_SavedAddressesSection> createState() => _SavedAddressesSectionState();
}

class _SavedAddressesSectionState extends ConsumerState<_SavedAddressesSection> {
  List<SavedAddress>? _addresses;
  bool _adding = false;
  bool _pending = false;
  String? _error;
  final TextEditingController _label = TextEditingController();
  final TextEditingController _address = TextEditingController();
  TripLocation _location = const TripLocation(address: '');

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _label.dispose();
    _address.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final client = await ref.read(apiClientProvider.future);
      final data = await client.get('saved-addresses');
      final list = (data as List).whereType<Map<String, dynamic>>().map(SavedAddress.fromJson).toList();
      if (mounted) setState(() => _addresses = list);
    } on ApiError catch (error) {
      if (mounted) {
        setState(() => _error = error.status == 401 ? 'SIGN_IN_REQUIRED' : 'LIST_FAILED');
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'LIST_FAILED');
    }
  }

  Future<void> _save() async {
    if (_pending) return;
    setState(() {
      _pending = true;
      _error = null;
    });
    try {
      final client = await ref.read(apiClientProvider.future);
      await client.post('saved-addresses', body: {
        'label': _label.text.trim(),
        'address': _address.text.trim(),
        if (_location.pin != null) 'pin': _location.pin!.toJson(),
      });
      if (!mounted) return;
      setState(() {
        _adding = false;
        _label.clear();
        _address.clear();
        _location = const TripLocation(address: '');
      });
      ref.invalidate(savedAddressesProvider);
      await _load();
    } on ApiError catch (error) {
      if (mounted) {
        setState(() => _error = error.status == 401 ? 'SIGN_IN_REQUIRED' : error.code);
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'REQUEST_FAILED');
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  Future<void> _remove(SavedAddress address) async {
    setState(() => _pending = true);
    try {
      final client = await ref.read(apiClientProvider.future);
      await client.delete('saved-addresses/${address.id}');
      ref.invalidate(savedAddressesProvider);
      await _load();
    } catch (_) {
      if (mounted) setState(() => _error = 'REQUEST_FAILED');
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.t;
    final language = widget.language;
    final scheme = Theme.of(context).colorScheme;
    final addresses = _addresses;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(t('Saved addresses', 'সংরক্ষিত ঠিকানা'),
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
            ),
            if (!_adding && addresses != null)
              TextButton.icon(
                onPressed: () => setState(() => _adding = true),
                icon: const Icon(Icons.add, size: 18),
                label: Text(t('Add an address', 'ঠিকানা যোগ করুন')),
              ),
          ],
        ),
        const SizedBox(height: 8),
        if (addresses == null && _error == null)
          Text(t('Loading saved addresses…', 'সংরক্ষিত ঠিকানা লোড হচ্ছে…'))
        else if (addresses != null && addresses.isEmpty && !_adding)
          Text(
            t('Save addresses to reuse when you book or request a quote.',
                'বুকিং বা ভাড়ার অনুরোধে আবার ব্যবহারের জন্য ঠিকানা সংরক্ষণ করুন।'),
            style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 13),
          )
        else if (addresses != null)
          for (final address in addresses)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Card(
                child: ListTile(
                  leading: const Icon(Icons.place_outlined),
                  title: Text(address.label, style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text(address.address, style: const TextStyle(fontSize: 12)),
                  isThreeLine: address.pin != null,
                  trailing: TextButton(
                    onPressed: _pending ? null : () => _remove(address),
                    style: TextButton.styleFrom(foregroundColor: scheme.error),
                    child: Text(t('Remove', 'সরান')),
                  ),
                ),
              ),
            ),
        if (_adding)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  TextField(
                    controller: _label,
                    maxLength: 60,
                    decoration: InputDecoration(
                      labelText: t('Label', 'নাম'),
                      hintText: t('Home or work', 'বাড়ি বা কর্মস্থল'),
                      counterText: '',
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _address,
                    maxLength: 120,
                    decoration: InputDecoration(
                      labelText: t('Address or landmark', 'ঠিকানা বা পরিচিত স্থান'),
                      counterText: '',
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      TextButton.icon(
                        onPressed: () async {
                          HapticFeedback.selectionClick();
                          final result = await showTripMapSheet(
                            context,
                            zoneId: 'bangladesh',
                            label: t('Saved address map', 'সংরক্ষিত ঠিকানার মানচিত্র'),
                            initial: _location,
                          );
                          if (result != null) {
                            setState(() {
                              _location = result;
                              if (result.address.trim().isNotEmpty && _address.text.isEmpty) {
                                _address.text = result.address;
                              }
                            });
                          }
                        },
                        icon: Icon(_location.pin != null ? Icons.edit_location : Icons.add_location_alt, size: 18),
                        label: Text(
                          _location.pin != null
                              ? t('Edit map location', 'মানচিত্রের অবস্থান বদলান')
                              : t('Set map location', 'মানচিত্রে অবস্থান নির্ধারণ করুন'),
                        ),
                      ),
                      if (_location.pin != null)
                        TextButton(
                          onPressed: () => setState(() => _location = TripLocation(address: _address.text)),
                          child: Text(t('Remove map location', 'মানচিত্রের অবস্থান সরান')),
                        ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton(
                          onPressed: _pending ? null : _save,
                          child: Text(_pending ? t('Please wait…', 'অপেক্ষা করুন…') : t('Save address', 'ঠিকানা সংরক্ষণ করুন')),
                        ),
                      ),
                      const SizedBox(width: 8),
                      TextButton(
                        onPressed: _pending
                            ? null
                            : () => setState(() {
                                  _adding = false;
                                  _error = null;
                                  _location = const TripLocation(address: '');
                                }),
                        child: Text(t('Cancel', 'বাতিল করুন')),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _error == 'LIST_FAILED'
                      ? t('Could not complete this address request. Try again.', 'ঠিকানার অনুরোধটি সম্পন্ন হয়নি। আবার চেষ্টা করুন।')
                      : _error == 'SAVED_ADDRESS_LABEL_EXISTS'
                          ? t('An address with that label already exists.', 'এই নামে একটি ঠিকানা রয়েছে।')
                          : _error == 'SAVED_ADDRESS_LIMIT'
                              ? t('Remove an address before adding another.', 'নতুন ঠিকানা যোগ করার আগে একটি ঠিকানা সরান।')
                              : messageForLanguage(_error!, language),
                  style: TextStyle(color: scheme.error, fontSize: 13),
                ),
                if (_error == 'LIST_FAILED')
                  TextButton(onPressed: _load, child: Text(t('Retry', 'আবার চেষ্টা করুন'))),
              ],
            ),
          ),
      ],
    );
  }
}
