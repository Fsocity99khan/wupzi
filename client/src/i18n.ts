import { useSyncExternalStore } from "react";

export type Lang = "en" | "hi";
let lang: Lang = "en";
const listeners = new Set<() => void>();

export function setLang(next: Lang) {
  if (next === lang) return;
  lang = next;
  document.documentElement.lang = next;
  listeners.forEach((f) => f());
}
/** Call in the top component of a screen so that everything under it redraws when the language changes. */
export const useLang = () => useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), () => lang);
export const locale = () => (lang === "hi" ? "hi-IN" : "en-IN");

/** The English text is the key, so anything without a translation still shows in English. {x} is filled from vars. */
export function t(text: string, vars: Record<string, string | number> = {}) {
  return (lang === "hi" ? HI[text] ?? text : text).replace(/\{(\w+)\}/g, (m, k) => String(vars[k] ?? m));
}

const HI: Record<string, string> = {
  // menu and common
  "Dashboard": "डैशबोर्ड", "Orders": "ऑर्डर", "Revenue": "कमाई", "QR Code": "QR कोड", "Settings": "सेटिंग्स", "Logout": "लॉग आउट",
  "Loading…": "लोड हो रहा है…", "Save changes": "बदलाव सेव करें", "Saved": "सेव हो गया", "Delete": "हटाएँ", "View": "देखें", "Print": "प्रिंट",
  "Download": "डाउनलोड", "Close": "बंद करें", "Cancel": "रद्द करें", "Previous": "पिछला", "Next": "अगला", "Page {page} of {pages}": "पेज {page} / {pages}",
  "Nothing here yet.": "अभी यहाँ कुछ नहीं है।", "Actions": "कार्रवाई", "Status": "स्थिति", "Customer": "ग्राहक", "Mobile": "मोबाइल",
  "new": "नया", "pending": "बाकी", "printing": "प्रिंट हो रहा", "completed": "पूरा", "cancelled": "रद्द", "open": "खुला", "closed": "बंद",
  "Paid": "भुगतान हुआ", "Unpaid": "बाकी भुगतान", "Cash": "नकद", "Card": "कार्ड", "UPI": "UPI",
  // dashboard
  "Today's orders": "आज के ऑर्डर", "Waiting": "इंतज़ार में", "Printing": "प्रिंट हो रहे", "Today's revenue": "आज की कमाई", "Latest new orders": "नए ऑर्डर",
  "Your shop is {status}. Customers cannot upload.": "आपकी दुकान {status} है। ग्राहक अपलोड नहीं कर सकते।",
  "Your subscription has ended. Customers cannot upload.": "आपका सब्सक्रिप्शन खत्म हो गया है। ग्राहक अपलोड नहीं कर सकते।",
  // orders
  "New": "नए", "All": "सभी", "Completed": "पूरे", "Customers": "ग्राहक सूची", "Name, order ID or mobile": "नाम, ऑर्डर ID या मोबाइल",
  "All statuses": "सभी स्थिति", "Any date": "कोई भी तारीख", "Today": "आज", "Yesterday": "कल", "Custom range": "तारीख चुनें",
  "Order": "ऑर्डर", "✓ Done": "✓ पूरा", "Note: {note}": "नोट: {note}", "{n} file(s)": "{n} फ़ाइल",
  "{m} min timer starts when you open or print a file": "फ़ाइल खोलने या प्रिंट करने पर {m} मिनट का टाइमर शुरू होगा",
  "Files deleted by timer": "टाइमर से फ़ाइलें हट गईं", "Files delete in {time}": "फ़ाइलें {time} में हटेंगी",
  "Orders count": "ऑर्डर", "Documents": "दस्तावेज़", "Last visit": "पिछली बार",
  "← All orders": "← सभी ऑर्डर", "Reprint": "दोबारा प्रिंट", "Restore": "वापस लाएँ", "Mark printing": "प्रिंट शुरू", "Mark completed": "पूरा हुआ",
  "Cancel order": "ऑर्डर रद्द करें", "No mobile number": "मोबाइल नंबर नहीं", "Cancel this order?": "यह ऑर्डर रद्द करें?",
  "Delete this order and its files for good?": "यह ऑर्डर और इसकी फ़ाइलें हमेशा के लिए हटाएँ?", "Delete this file for good?": "यह फ़ाइल हमेशा के लिए हटाएँ?",
  "Print instructions": "प्रिंट निर्देश", "Ready to print. Choose \"Actual size\" or 100% so the size stays correct.": "प्रिंट के लिए तैयार। सही साइज़ के लिए \"Actual size\" या 100% चुनें।",
  "Set paper size, copies, colour and sides in the print window before printing.": "प्रिंट करने से पहले प्रिंट विंडो में पेपर साइज़, कॉपी, रंग और साइड चुनें।",
  "File": "फ़ाइल", "Format": "प्रकार", "Size": "साइज़", "Pages": "पेज", "File deleted": "फ़ाइल हट गई",
  "Download to print. Keep Protected View on and do not enable macros.": "प्रिंट के लिए डाउनलोड करें। Protected View चालू रखें और macros चालू न करें।",
  "Activity": "गतिविधि", "Create invoice": "बिल बनाएँ", "View invoice": "बिल देखें",
  // preview
  "‹ Prev": "‹ पिछला", "Next ›": "अगला ›", "Full screen": "पूरी स्क्रीन",
  // revenue and invoices
  "This month": "इस महीने", "Money to collect": "वसूलना बाकी", "Last 7 days": "पिछले 7 दिन", "Invoices": "बिल", "+ New invoice": "+ नया बिल",
  "Invoice": "बिल", "No.": "नंबर", "Date": "तारीख", "Amount": "रकम", "Customer name": "ग्राहक का नाम", "Mobile number (optional)": "मोबाइल नंबर (ज़रूरी नहीं)",
  "Item": "सामान / काम", "Qty": "मात्रा", "Rate ₹": "रेट ₹", "+ Add item": "+ और जोड़ें", "Remove": "हटाएँ", "Total": "कुल",
  "Payment received": "पैसे मिल गए", "Paid by": "भुगतान का तरीका", "Save invoice": "बिल सेव करें", "Mark paid": "भुगतान हुआ", "Mark unpaid": "बाकी करें",
  "Delete this invoice? It will be removed from your revenue.": "यह बिल हटाएँ? यह कमाई से भी हट जाएगा।",
  "← Revenue": "← कमाई", "Print / Save as PDF": "प्रिंट / PDF सेव करें", "Bill to": "ग्राहक", "Thank you!": "धन्यवाद!",
  "Example: colour print, spiral binding": "जैसे: कलर प्रिंट, स्पाइरल बाइंडिंग",
  // price list
  "Price list": "रेट लिस्ट", "Enter your rates in rupees. Invoices for orders fill in from this list. Leave a box empty if you do not offer it.": "अपने रेट रुपये में भरें। ऑर्डर के बिल में रेट इसी लिस्ट से भर जाएँगे। जो सेवा आप नहीं देते, वह खाली छोड़ें।",
  "Documents and mini print": "दस्तावेज़ और मिनी प्रिंट", "Single side is the rate for one page. Back to back is the rate for one sheet with both sides printed.": "एक तरफ़ का रेट एक पेज का है। दोनों तरफ़ का रेट एक शीट का है जिसके दोनों ओर प्रिंट हो।",
  "per copy": "प्रति कॉपी", "per set": "प्रति सेट", "{n} photos": "{n} फ़ोटो", "Add from price list": "रेट लिस्ट से जोड़ें", "Set your price list": "अपनी रेट लिस्ट बनाएँ",
  "The page count is not known for this order. Check the quantity.": "इस ऑर्डर के पेज की संख्या पता नहीं है। मात्रा जाँच लें।",
  // QR
  "Download PDF": "PDF डाउनलोड करें",
  "Copy link": "लिंक कॉपी करें", "Copied": "कॉपी हो गया", "Regenerate": "नया QR बनाएँ", "Old posters and cards will stop working. Create a new QR code?": "पुराने पोस्टर और कार्ड काम करना बंद कर देंगे। नया QR कोड बनाएँ?",
  // settings
  "Shop": "दुकान", "Storage": "स्टोरेज", "Password": "पासवर्ड", "Help": "मदद", "Language": "भाषा",
  "Shop name": "दुकान का नाम", "Contact number": "संपर्क नंबर", "Email": "ईमेल", "Address": "पता", "City": "शहर", "State": "राज्य", "PIN code": "पिन कोड",
  "Opening hours": "खुलने का समय", "Welcome message": "स्वागत संदेश", "Shop logo (JPG or PNG, under 1 MB)": "दुकान का लोगो (JPG या PNG, 1 MB से कम)",
  "Logo updated": "लोगो बदल गया", "Accept customer uploads": "ग्राहकों से अपलोड लें", "Show contact details to customers": "ग्राहकों को संपर्क जानकारी दिखाएँ",
  "Change password": "पासवर्ड बदलें", "Current password": "मौजूदा पासवर्ड", "New password (8+ characters)": "नया पासवर्ड (8+ अक्षर)", "Repeat new password": "नया पासवर्ड दोबारा",
  "The two new passwords do not match.": "दोनों नए पासवर्ड मेल नहीं खाते।", "Password changed": "पासवर्ड बदल गया",
  "You are using a temporary password. Set your own to continue.": "आप अस्थायी पासवर्ड इस्तेमाल कर रहे हैं। आगे बढ़ने के लिए अपना पासवर्ड बनाएँ।",
  "{used} used": "{used} इस्तेमाल", "{used} used of {limit}": "{limit} में से {used} इस्तेमाल",
  "Files are deleted on the customer's 5 to 15 minute timer, which starts when you first open or print them. Unopened files are deleted after {days} days at most.":
    "फ़ाइलें ग्राहक के 5 से 15 मिनट के टाइमर पर हटती हैं, जो पहली बार खोलने या प्रिंट करने पर शुरू होता है। न खोली गई फ़ाइलें ज़्यादा से ज़्यादा {days} दिन में हट जाती हैं।",
  "Uploaded": "अपलोड हो गया", "Auto-delete": "अपने-आप हटेगी", "How can we help?": "हम कैसे मदद करें?", "Send to support": "सपोर्ट को भेजें",
  // customer page
  "Your name": "आपका नाम", "Next →": "आगे →", "Documents ": "दस्तावेज़", "Mini print / Collage": "मिनी प्रिंट / कोलाज", "ID card copy": "ID कार्ड कॉपी",
  "Passport photo": "पासपोर्ट फ़ोटो", "Choose paper size": "पेपर साइज़ चुनें", "Black & white": "ब्लैक एंड व्हाइट", "Colour": "रंगीन", "Number of copies": "कितनी कॉपी",
  "Sides": "साइड", "Single side": "एक तरफ़", "Back to back": "दोनों तरफ़", "Other instructions (optional)": "और निर्देश (ज़रूरी नहीं)",
  "Example: only pages 1 to 3, spiral binding": "जैसे: सिर्फ़ पेज 1 से 3, स्पाइरल बाइंडिंग",
  "Delete my files after the shop opens or prints them": "दुकान के खोलने या प्रिंट करने के बाद मेरी फ़ाइलें हटाएँ", "{n} min": "{n} मिनट",
  "Take or upload photo / document": "फ़ोटो / दस्तावेज़ खींचें या अपलोड करें", "Add more files or photos": "और फ़ाइलें या फ़ोटो जोड़ें",
  "PDF, JPG, PNG, DOC, DOCX · up to {mb} MB each": "PDF, JPG, PNG, DOC, DOCX · हर फ़ाइल {mb} MB तक",
  "Failed": "नहीं हुआ", "Ready": "तैयार", "Submit": "भेजें", "Sending…": "भेजा जा रहा है…", "Add at least one document": "कम से कम एक फ़ाइल जोड़ें",
  "This file type is not supported": "यह फ़ाइल प्रकार नहीं चलता", "Larger than {mb} MB": "{mb} MB से बड़ी",
  "Some files were not uploaded, so nothing has been sent yet. Remove them or tap Submit to retry.": "कुछ फ़ाइलें अपलोड नहीं हुईं, इसलिए अभी कुछ नहीं भेजा गया। उन्हें हटाएँ या दोबारा भेजें दबाएँ।",
  "Remove the file and submit again, or finish this order first.": "फ़ाइल हटाकर दोबारा भेजें, या पहले यह ऑर्डर पूरा करें।",
  "The finished sheet is larger than {mb} MB. Choose fewer pages.": "तैयार शीट {mb} MB से बड़ी है। कम पेज चुनें।",
  "I agree that {shop} may view, download and print these files to do my printing. Wupzi deletes the uploaded files {m} minutes after the shop first opens or prints them, and within {d} days if the shop never does. Copies the shop downloads or prints are held by the shop; ask the shop to delete them.":
    "मैं सहमत हूँ कि {shop} मेरी प्रिंटिंग के लिए ये फ़ाइलें देख, डाउनलोड और प्रिंट कर सकती है। Wupzi अपलोड की गई फ़ाइलें दुकान के पहली बार खोलने या प्रिंट करने के {m} मिनट बाद हटा देता है, और अगर दुकान न खोले तो {d} दिन के अंदर। दुकान की डाउनलोड या प्रिंट की गई कॉपी दुकान के पास रहती है; उन्हें हटाने के लिए दुकान से कहें।",
  "Your documents have been submitted successfully.": "आपके दस्तावेज़ भेज दिए गए हैं।", "Order ID": "ऑर्डर ID",
  "Files are deleted {m} minutes after the shop opens or prints them.": "दुकान के खोलने या प्रिंट करने के {m} मिनट बाद फ़ाइलें हट जाएँगी।",
  "Please share your order ID with the shop owner if required.": "ज़रूरत हो तो दुकानदार को अपनी ऑर्डर ID बताएँ।",
  "This shop is not accepting uploads at the moment.": "यह दुकान अभी अपलोड नहीं ले रही है।",
  "This shop has paused uploads. Please ask at the counter.": "इस दुकान ने अपलोड रोक रखा है। काउंटर पर पूछें।",
  "This shop's storage is full. Please ask at the counter.": "इस दुकान का स्टोरेज भर गया है। काउंटर पर पूछें।",
  "The server is busy. Please tap Submit again in a moment.": "सर्वर व्यस्त है। थोड़ी देर में दोबारा भेजें दबाएँ।",
  "No connection. Check your internet and retry.": "इंटरनेट नहीं है। जाँचकर दोबारा कोशिश करें।",
  // ID card, passport, mini print
  "Pages on each sheet": "हर शीट पर पेज", "Preparing…": "तैयार हो रहा है…", "Choose PDF or photos": "PDF या फ़ोटो चुनें",
  "Cropping…": "क्रॉप हो रहा है…", "Retake": "दोबारा खींचें", "📷 Camera": "📷 कैमरा", "Gallery": "गैलरी", "Adjust corners": "कोने ठीक करें", "Turn 180°": "180° घुमाएँ",
  "Use this": "इसे रखें", "Drag a dot if a corner is wrong.": "कोई कोना गलत हो तो बिंदु खींचें।", "Drag the four dots to the corners of your card.": "चारों बिंदु कार्ड के कोनों पर ले जाएँ।",
  "Put the card on a plain table of a different colour, and keep all four corners in the photo.": "कार्ड को अलग रंग की सादी मेज़ पर रखें और चारों कोने फ़ोटो में रखें।",
  "Front side": "आगे का हिस्सा", "Back side": "पीछे का हिस्सा", "{title} of your card": "आपके कार्ड का {title}",
  "Add front and back to order": "आगे और पीछे ऑर्डर में जोड़ें", "Add front only to order": "सिर्फ़ आगे का हिस्सा जोड़ें",
  "Making the background white…": "बैकग्राउंड सफ़ेद हो रहा है…", "White background": "सफ़ेद बैकग्राउंड", "Zoom": "ज़ूम",
  "Drag and zoom so that your face fills the dotted oval.": "खींचकर और ज़ूम करके चेहरा अंडाकार घेरे में लाएँ।",
  "Passport size is 35 × 45 mm. Take a front-facing photo. The background is made white for you.": "पासपोर्ट साइज़ 35 × 45 mm है। सामने से फ़ोटो लें। बैकग्राउंड अपने-आप सफ़ेद हो जाएगा।",
  "How many photos?": "कितनी फ़ोटो?", "Add {n} photos to order": "{n} फ़ोटो ऑर्डर में जोड़ें",
  "No face found, so the background was not changed.": "चेहरा नहीं मिला, इसलिए बैकग्राउंड नहीं बदला।",
  "The background could not be changed on this phone. Use a photo taken against a white wall.": "इस फ़ोन पर बैकग्राउंड नहीं बदल सका। सफ़ेद दीवार के सामने खींची फ़ोटो लगाएँ।",
  // New order alert
  "New order sound": "नए ऑर्डर की आवाज़", "Sound on": "आवाज़ चालू", "Sound off": "आवाज़ बंद", "Tap for sound": "आवाज़ के लिए दबाएँ", "New order": "नया ऑर्डर",
};
