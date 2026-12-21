import '../state/language_provider.dart' show AppLanguage;

import 'domain_labels.dart';

/// Machine error code -> bilingual customer message, ported verbatim from
/// checkout.tsx, login/page.tsx, payment-action.tsx, saved-addresses.tsx,
/// account-screen.tsx, complete-profile/page.tsx and information-page.tsx.
/// The completeness of this table is locked in by api/error_messages_test.
const errorMessages = <String, BilingualLabel>{
  // Quotes and bookings (checkout.tsx)
  'AVAILABILITY_CHANGED': BilingualLabel(
    'This car could not be reserved for that time. Edit the trip and choose another pickup time.',
    'এই সময়ে গাড়িটি সংরক্ষণ করা যায়নি। যাত্রার সময় পরিবর্তন করুন।',
  ),
  'INVALID_RETURN_TIME': BilingualLabel(
    'Choose a return time within the window shown in your trip details.',
    'যাত্রার বিবরণে দেখানো সময়সীমার মধ্যে ফেরার সময় বেছে নিন।',
  ),
  'RETURN_TIME_OR_RATE_UNAVAILABLE': BilingualLabel(
    'This round-trip fare is unavailable for the selected route, vehicle, or return time. Edit your trip to continue.',
    'বাছাই করা রুট, গাড়ি বা ফেরার সময়ের জন্য যাওয়া-আসার ভাড়া পাওয়া যাচ্ছে না। চালিয়ে যেতে যাত্রার তথ্য বদলান।',
  ),
  'RATE_UNAVAILABLE': BilingualLabel(
    'This fare is no longer available. Edit your trip to choose another option.',
    'এই ভাড়া আর পাওয়া যাচ্ছে না। অন্য বিকল্প বেছে নিতে যাত্রার তথ্য বদলান।',
  ),
  'INVALID_CITY_REGION': BilingualLabel(
    'Edit the trip and choose valid pickup and drop-off regions.',
    'যাত্রার স্থান ও গন্তব্যের সঠিক অঞ্চল বেছে নিন।',
  ),
  'INVALID_DISTRICT_REGION': BilingualLabel(
    'Choose a region from the selected district for each stop that needs one.',
    'প্রতিটি প্রযোজ্য ঠিকানার জন্য বেছে নেওয়া জেলার একটি অঞ্চল নির্বাচন করুন।',
  ),
  'INVALID_AIRPORT_ROUTE': BilingualLabel(
    'Choose an airport and a served area for your transfer.',
    'ট্রান্সফারের জন্য একটি বিমানবন্দর ও সেবার আওতায় থাকা এলাকা বেছে নিন।',
  ),
  'INVALID_TRIP_LOCATION': BilingualLabel(
    'Check the pickup and drop-off addresses and their map locations.',
    'যাত্রার স্থান, গন্তব্যের ঠিকানা ও মানচিত্রের অবস্থান যাচাই করুন।',
  ),
  'QUOTE_EXPIRED': BilingualLabel(
    'Your fare expired. Refresh it to continue.',
    'ভাড়ার মেয়াদ শেষ। চালিয়ে যেতে ভাড়া আবার দেখুন।',
  ),
  'SIGN_IN_REQUIRED': BilingualLabel(
    'Your session expired. Sign in again.',
    'সেশনের মেয়াদ শেষ। আবার সাইন ইন করুন।',
  ),
  // Sign-in (login/page.tsx)
  'INVALID_OTP': BilingualLabel(
    'That code is incorrect or expired.',
    'কোডটি ভুল অথবা এর মেয়াদ শেষ।',
  ),
  'OTP_RESEND_LIMIT': BilingualLabel(
    'Wait a minute before requesting a new code.',
    'নতুন কোড চাওয়ার আগে এক মিনিট অপেক্ষা করুন।',
  ),
  'OTP_RATE_LIMIT': BilingualLabel(
    'Wait a minute before requesting a new code.',
    'নতুন কোড চাওয়ার আগে এক মিনিট অপেক্ষা করুন।',
  ),
  'INVALID_PHONE': BilingualLabel(
    'Enter a valid Bangladesh mobile number.',
    'সঠিক বাংলাদেশি মোবাইল নম্বর লিখুন।',
  ),
  'INVALID_EMAIL': BilingualLabel(
    'Enter a valid email address.',
    'সঠিক ইমেইল ঠিকানা লিখুন।',
  ),
  'EMAIL_DELIVERY_UNAVAILABLE': BilingualLabel(
    'The email could not be sent. Try again later or sign in by mobile.',
    'ইমেইল পাঠানো যায়নি। পরে চেষ্টা করুন বা মোবাইল দিয়ে সাইন ইন করুন।',
  ),
  'ALTERNATE_AUTH_UNAVAILABLE': BilingualLabel(
    'This sign-in method is unavailable. Use your mobile number.',
    'এই পদ্ধতি এখন উপলভ্য নয়। মোবাইল নম্বর ব্যবহার করুন।',
  ),
  'EMAIL_AUTH_UNAVAILABLE': BilingualLabel(
    'This sign-in method is unavailable. Use your mobile number.',
    'এই পদ্ধতি এখন উপলভ্য নয়। মোবাইল নম্বর ব্যবহার করুন।',
  ),
  'OAUTH_UNAVAILABLE': BilingualLabel(
    'This sign-in method is unavailable. Use your mobile number.',
    'এই পদ্ধতি এখন উপলভ্য নয়। মোবাইল নম্বর ব্যবহার করুন।',
  ),
  'OAUTH_FAILED': BilingualLabel(
    'Sign-in with the provider did not complete. Try again.',
    'এই পদ্ধতিতে সাইন ইন সম্পন্ন হয়নি। আবার চেষ্টা করুন।',
  ),
  'IDENTITY_LINK_EXPIRED': BilingualLabel(
    'This sign-in request expired. Start again.',
    'সাইন-ইন অনুরোধের মেয়াদ শেষ। আবার শুরু করুন।',
  ),
  'IDENTITY_ALREADY_LINKED': BilingualLabel(
    'This sign-in method is already linked to another bCarz account.',
    'এই সাইন-ইন পদ্ধতি অন্য একটি bCarz অ্যাকাউন্টে যুক্ত আছে।',
  ),
  'SMS_NOT_CONFIGURED': BilingualLabel(
    'SMS verification is currently unavailable.',
    'এখন এসএমএস যাচাই করা যাচ্ছে না।',
  ),
  'SMS_UNAVAILABLE': BilingualLabel(
    'SMS verification is currently unavailable.',
    'এখন এসএমএস যাচাই করা যাচ্ছে না।',
  ),
  'HTTPS_REQUIRED': BilingualLabel(
    'SMS verification is currently unavailable.',
    'এখন এসএমএস যাচাই করা যাচ্ছে না।',
  ),
  // Payments (payment-action.tsx)
  'PAYMENT_STARTING': BilingualLabel(
    'Your checkout is being prepared. Try again in a few seconds.',
    'চেকআউট প্রস্তুত হচ্ছে। কয়েক সেকেন্ড পরে আবার চেষ্টা করুন।',
  ),
  'BOOKING_NOT_PAYABLE': BilingualLabel(
    'This reservation can no longer accept payment. Open My Bookings to check its status.',
    'এই বুকিংয়ে আর পেমেন্ট নেওয়া যাবে না। অবস্থা জানতে আমার বুকিং দেখুন।',
  ),
  'PAYMENT_UNDER_REVIEW': BilingualLabel(
    'Your payment is under review. Please do not pay again.',
    'আপনার পেমেন্ট পর্যালোচনায় আছে। অনুগ্রহ করে আবার পেমেন্ট করবেন না।',
  ),
  'PAYMENT_METHOD_UNAVAILABLE': BilingualLabel(
    'This method is unavailable. Try All payment methods.',
    'এই পদ্ধতিটি উপলভ্য নয়। সব পেমেন্ট পদ্ধতি থেকে বেছে নিন।',
  ),
  'PAYMENT_EMAIL_REQUIRED': BilingualLabel(
    'Email for the payment receipt',
    'পেমেন্ট রসিদের ইমেইল',
  ),
  'PAYMENT_NOT_REQUIRED': BilingualLabel(
    'No online advance is required for this trip.',
    'এই যাত্রায় অনলাইনে অগ্রিম দিতে হবে না।',
  ),
  'PAYMENT_UNAVAILABLE': BilingualLabel(
    'Online payment is currently unavailable. Your booking stays visible in My Bookings.',
    'অনলাইন পেমেন্ট এখন উপলভ্য নয়। আমার বুকিংয়ে আপনার বুকিংটি দেখতে পাবেন।',
  ),
  'PAYMENT_GATEWAY_UNAVAILABLE': BilingualLabel(
    'Online payment is currently unavailable. Your booking stays visible in My Bookings.',
    'অনলাইন পেমেন্ট এখন উপলভ্য নয়। আমার বুকিংয়ে আপনার বুকিংটি দেখতে পাবেন।',
  ),
  // Profile, addresses, inquiries
  'PROFILE_REQUIRED': BilingualLabel(
    'Complete your profile before booking.',
    'বুকিং করার আগে আপনার প্রোফাইল সম্পূর্ণ করুন।',
  ),
  'INVALID_PROFILE_NAME': BilingualLabel(
    'Enter your full name using at least two characters.',
    'অন্তত দুইটি অক্ষর দিয়ে আপনার পুরো নাম লিখুন।',
  ),
  'INVALID_PROFILE_EMAIL': BilingualLabel(
    'Enter a valid email or leave it blank.',
    'সঠিক ইমেইল লিখুন অথবা খালি রাখুন।',
  ),
  'SAVED_ADDRESS_LABEL_EXISTS': BilingualLabel(
    'An address with that label already exists.',
    'এই নামে একটি ঠিকানা রয়েছে।',
  ),
  'SAVED_ADDRESS_LIMIT': BilingualLabel(
    'Remove an address before adding another.',
    'নতুন ঠিকানা যোগ করার আগে একটি ঠিকানা সরান।',
  ),
  'INVALID_SAVED_ADDRESS': BilingualLabel(
    'Could not complete this address request. Try again.',
    'ঠিকানার অনুরোধটি সম্পন্ন হয়নি। আবার চেষ্টা করুন।',
  ),
  'INQUIRY_RATE_LIMIT': BilingualLabel(
    'Too many requests. Try again later.',
    'অনেকগুলো অনুরোধ পাঠানো হয়েছে। পরে আবার চেষ্টা করুন।',
  ),
  'INVALID_INQUIRY': BilingualLabel(
    'Enter a subject and a message of at least 10 characters.',
    'একটি বিষয় এবং কমপক্ষে ১০ অক্ষরের বার্তা লিখুন।',
  ),
  // Generic
  'INVALID_ORIGIN': BilingualLabel(
    'The app is not authorized for this server. Check the base URL in Settings.',
    'এই সার্ভারে অ্যাপটির অনুমতি নেই। সেটিংসে বেস ইউআরএল দেখুন।',
  ),
  'REQUEST_FAILED': BilingualLabel(
    'Could not complete this step. Check your details and try again.',
    'এই ধাপটি সম্পন্ন হয়নি। তথ্য যাচাই করে আবার চেষ্টা করুন।',
  ),
};

/// Fallback message shared by all unmapped codes.
const unmappedError = BilingualLabel(
  'Could not complete this step. Check your details and try again.',
  'এই ধাপটি সম্পন্ন হয়নি। তথ্য যাচাই করে আবার চেষ্টা করুন।',
);

BilingualLabel messageFor(String code) => errorMessages[code] ?? unmappedError;

String messageForLanguage(String code, AppLanguage language) {
  final label = messageFor(code);
  return language == AppLanguage.bn ? label.bn : label.en;
}
