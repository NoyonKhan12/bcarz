import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../api/api_client.dart';
import '../../format/dates.dart';
import '../../format/money.dart';
import '../../i18n/domain_labels.dart';
import '../../i18n/t.dart';
import '../../models/models.dart';
import '../../state/api_provider.dart';
import '../../state/session_provider.dart';
import '../../widgets/booking_route.dart';
import '../../widgets/common.dart';
import '../../widgets/option_tabs.dart';

class BookingsTabScreen extends ConsumerStatefulWidget {
  const BookingsTabScreen({super.key});

  @override
  ConsumerState<BookingsTabScreen> createState() => _BookingsTabScreenState();
}

enum _BookingFilter { all, active, past }

enum _BookingsError { list, more, session, profile }

class _BookingsTabScreenState extends ConsumerState<BookingsTabScreen> {
  List<Booking>? _items;
  _BookingFilter _filter = _BookingFilter.all;
  _BookingsError? _error;
  bool _loading = false;
  bool _loadingMore = false;
  bool _more = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _load();
    });
  }

  Future<void> _load({bool more = false}) async {
    if (_loading || _loadingMore || (more && !_more)) return;
    final cursor = more ? _items?.lastOrNull?.id : null;
    setState(() {
      _loading = !more;
      _loadingMore = more;
    });
    try {
      final client = await ref.read(apiClientProvider.future);
      final data = await client.get(
        'bookings',
        query: cursor == null ? null : {'before': cursor},
      );
      final page = (data as List)
          .whereType<Map<String, dynamic>>()
          .map(Booking.fromJson)
          .toList();
      if (!mounted) return;
      setState(() {
        _items = cursor == null ? page : [..._items!, ...page];
        _more = page.length == 25;
        _error = null;
      });
    } on ApiError catch (error) {
      if (!mounted) return;
      if (error.status == 401) {
        ref.read(sessionProvider.notifier).handleUnauthorized();
      }
      setState(
        () => _error = switch (error.status) {
          401 => _BookingsError.session,
          403 => _BookingsError.profile,
          _ => more ? _BookingsError.more : _BookingsError.list,
        },
      );
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = more ? _BookingsError.more : _BookingsError.list,
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
          _loadingMore = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final bangla = LanguageProvider.of(context) == AppLanguage.bn;
    final session = ref.watch(sessionProvider);
    final theme = Theme.of(context);
    final items = _items;
    final error = session.status == SessionStatus.signedOut
        ? _BookingsError.session
        : session.needsProfile
        ? _BookingsError.profile
        : _error;
    final canShowBookings =
        error != _BookingsError.session && error != _BookingsError.profile;
    final displayed = items?.where(
      (booking) => switch (_filter) {
        _BookingFilter.all => true,
        _BookingFilter.active => booking.isActive,
        _BookingFilter.past => !booking.isActive,
      },
    );
    final bookLabel = t('Book a ride', 'গাড়ি বুক করুন');

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 640),
            child: RefreshIndicator(
              onRefresh: () async {
                HapticFeedback.selectionClick();
                await _load();
              },
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 20, 16, 28),
                children: [
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 12,
                    runSpacing: 8,
                    children: [
                      Text(
                        t('My bookings', 'আমার বুকিং'),
                        style: theme.textTheme.headlineMedium?.copyWith(
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      if (canShowBookings && items?.isNotEmpty == true)
                        OutlinedButton.icon(
                          onPressed: () => context.go('/'),
                          icon: const Icon(Icons.add_rounded, size: 18),
                          label: Text(bookLabel),
                        ),
                    ],
                  ),
                  const SizedBox(height: 20),
                  if (error != null && error != _BookingsError.more) ...[
                    _errorCard(context, t, error),
                    const SizedBox(height: 16),
                  ],
                  if (items == null && error == null)
                    for (var i = 0; i < 2; i++) ...[
                      const Skeleton(height: 184, radius: 16),
                      const SizedBox(height: 14),
                    ],
                  if (canShowBookings &&
                      items != null &&
                      displayed != null) ...[
                    if (items.isNotEmpty) ...[
                      OptionTabs<_BookingFilter>(
                        options: [
                          (_BookingFilter.all, t('All', 'সব'), null),
                          (_BookingFilter.active, t('Active', 'সক্রিয়'), null),
                          (_BookingFilter.past, t('Past', 'আগের'), null),
                        ],
                        selected: _filter,
                        onChanged: (filter) {
                          HapticFeedback.selectionClick();
                          setState(() => _filter = filter);
                        },
                      ),
                      const SizedBox(height: 16),
                    ],
                    if (displayed.isEmpty)
                      Card(
                        child: EmptyState(
                          message: switch (_filter) {
                            _BookingFilter.all => t(
                              'You haven’t booked a ride yet.',
                              'আপনি এখনও কোনো গাড়ি বুক করেননি।',
                            ),
                            _BookingFilter.active => t(
                              'No active bookings.',
                              'কোনো সক্রিয় বুকিং নেই।',
                            ),
                            _BookingFilter.past => t(
                              'No past bookings.',
                              'আগের কোনো বুকিং নেই।',
                            ),
                          },
                          action: items.isEmpty
                              ? FilledButton.icon(
                                  onPressed: () => context.go('/'),
                                  icon: const Icon(Icons.add_rounded, size: 18),
                                  label: Text(bookLabel),
                                )
                              : TextButton(
                                  onPressed: () => setState(
                                    () => _filter = _BookingFilter.all,
                                  ),
                                  child: Text(
                                    t('Show all bookings', 'সব বুকিং দেখুন'),
                                  ),
                                ),
                        ),
                      )
                    else
                      for (final booking in displayed)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 14),
                          child: _BookingCard(
                            key: ValueKey(booking.id),
                            booking: booking,
                            bangla: bangla,
                          ),
                        ),
                    if (_more) ...[
                      const SizedBox(height: 8),
                      if (error == _BookingsError.more)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Text(
                            t(
                              'Couldn’t load more bookings.',
                              'আরও বুকিং লোড করা যায়নি।',
                            ),
                            textAlign: TextAlign.center,
                            style: TextStyle(color: theme.colorScheme.error),
                          ),
                        ),
                      OutlinedButton(
                        onPressed: _loading || _loadingMore
                            ? null
                            : () => _load(more: true),
                        child: Text(
                          _loadingMore
                              ? t('Loading…', 'লোড হচ্ছে…')
                              : t('Load more bookings', 'আরও বুকিং দেখুন'),
                        ),
                      ),
                    ],
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _errorCard(BuildContext context, Bilingual t, _BookingsError error) {
    return Card(
      child: switch (error) {
        _BookingsError.session => EmptyState(
          message: t(
            'Please sign in to see your bookings.',
            'আপনার বুকিং দেখতে সাইন ইন করুন।',
          ),
          action: FilledButton(
            onPressed: () => context.go('/sign-in?next=/bookings'),
            child: Text(t('Sign in', 'সাইন ইন')),
          ),
        ),
        _BookingsError.profile => EmptyState(
          message: t(
            'Complete your profile to see your bookings.',
            'আপনার বুকিং দেখতে প্রোফাইল সম্পূর্ণ করুন।',
          ),
          action: FilledButton(
            onPressed: () => context.go('/complete-profile?next=/bookings'),
            child: Text(
              t('Complete your profile', 'আপনার প্রোফাইল সম্পূর্ণ করুন'),
            ),
          ),
        ),
        _BookingsError.list || _BookingsError.more => ErrorView(
          message: t(
            'Couldn’t load your bookings.',
            'আপনার বুকিং লোড করা যায়নি।',
          ),
          onRetry: _loading ? null : () => _load(),
        ),
      },
    );
  }
}

class _BookingCard extends StatelessWidget {
  const _BookingCard({super.key, required this.booking, required this.bangla});

  final Booking booking;
  final bool bangla;

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final vehicle = vehicles[booking.vehicleClass];
    final service = booking.service == 'airport'
        ? airportTransferLabels[airportDirectionForDestination(
            booking.destinationZone,
          )]
        : serviceNames[booking.service];
    final caption = theme.textTheme.bodySmall?.copyWith(
      color: scheme.onSurfaceVariant,
    );

    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () {
          HapticFeedback.selectionClick();
          context.go('/bookings/${booking.id}');
        },
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.start,
                spacing: 12,
                runSpacing: 8,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 4,
                    children: [
                      Text(
                        service?.forLanguage(bangla) ?? booking.service,
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(booking.bookingCode, style: caption),
                    ],
                  ),
                  StatusPill(booking.status, compact: true),
                ],
              ),
              const SizedBox(height: 14),
              BookingRoute(booking: booking),
              const SizedBox(height: 14),
              Wrap(
                spacing: 16,
                runSpacing: 8,
                children: [
                  _BookingMetadata(
                    icon: Icons.event_outlined,
                    label:
                        '${formatDhaka(booking.pickupAt, bangla: bangla)} · ${t('Dhaka time', 'ঢাকা সময়')}',
                  ),
                  if (vehicle != null)
                    _BookingMetadata(
                      icon: Icons.directions_car_outlined,
                      label: bangla ? vehicle.bn : vehicle.en,
                    ),
                ],
              ),
              const Divider(height: 28),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 12,
                runSpacing: 8,
                children: [
                  if (booking.totalPaisa != null)
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      spacing: 3,
                      children: [
                        Text(t('Total fare', 'মোট ভাড়া'), style: caption),
                        Text(
                          formatMoney(booking.totalPaisa!, bangla: bangla),
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ],
                    ),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    spacing: 6,
                    children: [
                      Flexible(
                        child: Text(
                          t('View details', 'বিস্তারিত দেখুন'),
                          style: theme.textTheme.labelLarge?.copyWith(
                            color: scheme.primary,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      Icon(
                        Icons.arrow_forward_rounded,
                        color: scheme.primary,
                        size: 18,
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _BookingMetadata extends StatelessWidget {
  const _BookingMetadata({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = theme.colorScheme.onSurfaceVariant;
    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: 6,
      children: [
        Icon(icon, color: color, size: 17),
        Flexible(
          child: Text(
            label,
            style: theme.textTheme.bodySmall?.copyWith(color: color),
          ),
        ),
      ],
    );
  }
}
