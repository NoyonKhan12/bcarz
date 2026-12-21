import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../format/dates.dart';
import '../models/models.dart';

/// Booking draft persisted across sign-in redirects and app restarts,
/// mirroring sessionStorage['bcarz-booking-draft'] on the web. The web
/// clears the draft on logout and after "Edit trip"; the app does the same.
class BookingDraft {
  const BookingDraft({
    required this.service,
    required this.date,
    required this.time,
    this.returnDate,
    this.returnTime,
    required this.pickupLocation,
    required this.dropoffLocation,
    this.pickupRegion,
    this.dropoffRegion,
    this.pickupZone,
    this.dropoffZone,
    this.selectedClass,
  });

  final String service;
  final String date;
  final String time;
  final String? returnDate;
  final String? returnTime;
  final TripLocation pickupLocation;
  final TripLocation dropoffLocation;
  final String? pickupRegion;
  final String? dropoffRegion;
  final String? pickupZone;
  final String? dropoffZone;
  final String? selectedClass;

  Map<String, dynamic> toJson() => {
        'service': service,
        'date': date,
        'time': time,
        if (returnDate != null) 'returnDate': returnDate,
        if (returnTime != null) 'returnTime': returnTime,
        'pickupLocation': pickupLocation.toJson(),
        'dropoffLocation': dropoffLocation.toJson(),
        if (pickupRegion != null) 'pickupRegion': pickupRegion,
        if (dropoffRegion != null) 'dropoffRegion': dropoffRegion,
        if (pickupZone != null) 'pickupZone': pickupZone,
        if (dropoffZone != null) 'dropoffZone': dropoffZone,
        if (selectedClass != null) 'selectedClass': selectedClass,
      };

  factory BookingDraft.fromJson(Map<String, dynamic> json) => BookingDraft(
        service: json['service'] as String,
        date: json['date'] as String,
        time: json['time'] as String,
        returnDate: json['returnDate'] as String?,
        returnTime: json['returnTime'] as String?,
        pickupLocation: TripLocation.fromJson(json['pickupLocation']),
        dropoffLocation: TripLocation.fromJson(json['dropoffLocation']),
        pickupRegion: json['pickupRegion'] as String?,
        dropoffRegion: json['dropoffRegion'] as String?,
        pickupZone: json['pickupZone'] as String?,
        dropoffZone: json['dropoffZone'] as String?,
        selectedClass: json['selectedClass'] as String?,
      );
}

/// Web-parity validation on restore: valid future time, both locations with
/// addresses 3–160 chars, and for City service both regions set.
bool draftRestorable(BookingDraft draft) {
  if (quoteInstant(draft.date, draft.time) == null) return false;
  for (final location in [draft.pickupLocation, draft.dropoffLocation]) {
    final trimmed = location.address.trim();
    if (trimmed.length < 3 || trimmed.length > 160) return false;
  }
  if (draft.service == 'city') {
    final pickup = draft.pickupRegion;
    final dropoff = draft.dropoffRegion;
    if (pickup == null || pickup.isEmpty || dropoff == null || dropoff.isEmpty) {
      return false;
    }
  }
  return const ['city', 'airport', 'interdistrict', 'return'].contains(draft.service);
}

const _draftKey = 'bcarz_booking_draft';

class DraftController extends Notifier<BookingDraft?> {
  @override
  BookingDraft? build() {
    _load();
    return null;
  }

  Future<void> _load() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_draftKey);
    if (raw == null) return;
    try {
      final json = jsonDecode(raw) as Map<String, dynamic>;
      final draft = BookingDraft.fromJson(json);
      if (draftRestorable(draft)) state = draft;
    } catch (_) {
      await prefs.remove(_draftKey);
    }
  }

  Future<void> save(BookingDraft draft) async {
    state = draft;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_draftKey, jsonEncode(draft.toJson()));
  }

  Future<void> clear() async {
    state = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_draftKey);
  }
}

final draftProvider = NotifierProvider<DraftController, BookingDraft?>(DraftController.new);
