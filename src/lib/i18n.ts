import { LabResultStatus, MemberRole, MetricFlag, AnnouncementPriority } from '../types';

export type AppLang = 'en' | 'ar';

export const VISITOR_LANG_STORAGE_KEY = 'labpass_visitor_language';

export function getInitialVisitorLanguage(): AppLang {
  try {
    const saved = window.localStorage.getItem(VISITOR_LANG_STORAGE_KEY);
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ar')) {
    return 'ar';
  }
  return 'en';
}

export function saveVisitorLanguage(lang: AppLang): void {
  try {
    window.localStorage.setItem(VISITOR_LANG_STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

export function translateRole(role: MemberRole | 'owner', lang: AppLang): string {
  if (lang === 'ar') {
    if (role === 'owner') return 'المالك';
    if (role === 'admin') return 'مشرف';
    if (role === 'doctor') return 'طبيب';
    if (role === 'workstation') return 'محطة مختبر';
    return 'زائر';
  }
  if (role === 'owner') return 'Owner';
  if (role === 'admin') return 'Admin';
  if (role === 'doctor') return 'Doctor';
  if (role === 'workstation') return 'Workstation';
  return 'Visitor';
}

export function translateStatus(status: LabResultStatus, lang: AppLang): string {
  if (lang === 'ar') {
    switch (status) {
      case 'NORMAL':
        return 'طبيعي';
      case 'ATTENTION':
        return 'يحتاج متابعة';
      case 'CRITICAL':
        return 'حرج';
      case 'PENDING':
      default:
        return 'قيد الانتظار';
    }
  }
  switch (status) {
    case 'NORMAL':
      return 'Normal';
    case 'ATTENTION':
      return 'Attention';
    case 'CRITICAL':
      return 'Critical';
    case 'PENDING':
    default:
      return 'Pending';
  }
}

export function translateMetricFlag(flag: MetricFlag, lang: AppLang): string {
  if (lang === 'ar') {
    switch (flag) {
      case 'HIGH':
        return 'مرتفع';
      case 'LOW':
        return 'منخفض';
      case 'CRITICAL':
        return 'حرج';
      case 'NORMAL':
      default:
        return 'طبيعي';
    }
  }
  switch (flag) {
    case 'HIGH':
      return 'High';
    case 'LOW':
      return 'Low';
    case 'CRITICAL':
      return 'Critical';
    case 'NORMAL':
    default:
      return 'Normal';
  }
}

export function translatePriority(priority: AnnouncementPriority, lang: AppLang): string {
  if (lang === 'ar') {
    switch (priority) {
      case 'URGENT':
        return 'عاجل';
      case 'IMPORTANT':
        return 'مهم';
      case 'NORMAL':
      default:
        return 'عادي';
    }
  }
  switch (priority) {
    case 'URGENT':
      return 'Urgent';
    case 'IMPORTANT':
      return 'Important';
    case 'NORMAL':
    default:
      return 'Normal';
  }
}

export function formatAnnouncementTime(value: Date | null, lang: AppLang): string {
  if (!value) return lang === 'ar' ? 'الآن' : 'Just now';
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(value);
  } catch {
    return value.toLocaleString();
  }
}

export function getTranslations(lang: AppLang) {
  const isAr = lang === 'ar';
  return {
    isAr,
    copyright: isAr
      ? '© 2026 Eon-Tech. جميع الحقوق محفوظة.'
      : '© 2026 Eon-Tech. All rights reserved.',

    // Common
    close: isAr ? 'إغلاق' : 'Close',
    cancel: isAr ? 'إلغاء' : 'Cancel',
    back: isAr ? 'رجوع' : 'Back',
    copy: isAr ? 'نسخ' : 'Copy',
    copied: isAr ? 'تم النسخ' : 'Copied',
    loading: isAr ? 'جارٍ التحميل...' : 'Loading...',
    retry: isAr ? 'إعادة المحاولة' : 'Retry',
    clear: isAr ? 'مسح' : 'Clear',
    offlineBanner: isAr
      ? 'أنت غير متصل بالإنترنت — النتائج المحفوظة متاحة؛ والمزامنة تتوقف مؤقتاً.'
      : 'Offline — cached results visible; sync paused.',

    // Top bar / notifications / PWA
    announcementsAria: (unread: number) =>
      isAr
        ? unread > 0
          ? `الإعلانات (${unread} غير مقروءة)`
          : 'الإعلانات'
        : unread > 0
          ? `Announcements (${unread} unread)`
          : 'Announcements',
    installApp: isAr ? 'تثبيت' : 'Install',
    installGuideTitle: isAr ? 'إضافة LabPass للشاشة الرئيسية' : 'Add LabPass to Home Screen',
    installGuideSubtitle: isAr
      ? 'ثبّت LabPass على جهاز iPhone أو iPad للوصول السريع بملء الشاشة.'
      : 'Install LabPass on iPhone or iPad for fast, full-screen access.',
    installStep1: isAr
      ? 'اضغط على زر المشاركة في شريط Safari بالأسفل.'
      : 'Tap the Share button in the Safari toolbar.',
    installStep2: isAr
      ? 'مرّر لأسفل واختر "إضافة إلى الصفحة الرئيسية".'
      : 'Scroll down and tap "Add to Home Screen".',
    installStep3: isAr
      ? 'اضغط على "إضافة" لفتح LabPass كتطبيق مستقل.'
      : 'Tap "Add" to launch LabPass as a standalone app.',
    gotIt: isAr ? 'حسناً' : 'Got it',
    signOut: isAr ? 'تسجيل الخروج' : 'Sign out',
    newAnnouncement: isAr ? 'إعلان جديد' : 'New Announcement',
    dismiss: isAr ? 'إغلاق' : 'Dismiss',

    // Groups Hub
    hubGreeting: (name: string) =>
      isAr ? `مرحباً، ${name}` : `Welcome, ${name}`,
    hubSubtitle: isAr
      ? 'امسح باركود المختبر أو أدخل رمز الانضمام للوصول إلى نتائجك.'
      : 'Scan a lab pass or enter a join code to access your lab results.',
    scanQrTitle: isAr ? 'مسح QR / باركود' : 'Scan QR / Barcode',
    scanQrSub: isAr ? 'استخدم الكاميرا أو اختر صورة' : 'Use camera or pick a photo',
    enterCodeTitle: isAr ? 'إدخال رمز' : 'Enter Code',
    enterCodeSub: isAr ? 'رمز انضمام زائر أو دعوة مشرف' : 'Visitor join code or admin invite',
    joinedGroupsHeading: isAr ? 'المجموعات المنضم إليها' : 'Joined groups',
    loadingGroups: isAr ? 'جارٍ تحميل مجموعاتك...' : 'Loading your groups...',
    noGroupsTitle: isAr ? 'لا توجد مجموعات مختبر بعد' : 'No lab groups yet',
    noGroupsSub: isAr
      ? 'امسح باركود المختبر أو أدخل رمز الانضمام لإضافة أول مجموعة لك.'
      : 'Scan a lab QR/barcode or enter a join code to add your first group.',
    groupCount: (count: number) =>
      isAr
        ? count === 1
          ? 'مجموعة واحدة'
          : count === 2
            ? 'مجموعتان'
            : `${count} مجموعات`
        : `${count} ${count === 1 ? 'group' : 'groups'}`,
    openGroup: isAr ? 'فتح' : 'Open',

    // Group Workspace
    visitorAccess: isAr ? 'وصول زائر' : 'Visitor access',
    backToGroups: isAr ? 'العودة إلى المجموعات' : 'Back to groups',
    tabSearch: isAr ? 'بحث' : 'Search',
    tabLabPass: isAr ? 'بطاقة المختبر' : 'Lab Pass',
    loadingGroup: isAr ? 'جارٍ تحميل المجموعة...' : 'Loading group...',
    unableToLoadGroup: isAr ? 'تعذر تحميل المجموعة' : 'Unable to load group',
    accessRemovedTitle: isAr ? 'تم إلغاء الصلاحية' : 'Access Removed',
    accessRemovedDesc: isAr
      ? 'لم تعد عضواً في هذه المجموعة. إذا كان لديك رمز انضمام أو دعوة جديدة، قم بإزالة هذا الاختصار من قائمتك أولاً ثم انضم مجدداً.'
      : 'You are no longer a member of this group. If you have a new join code or invite, remove this bookmark from your list first and rejoin.',
    removeFromList: isAr ? 'إزالة من قائمتي' : 'Remove from My List',
    removing: isAr ? 'جارٍ الإزالة...' : 'Removing...',
    removedToast: isAr ? 'تمت الإزالة من قائمة مجموعاتك.' : 'Removed from your groups list.',
    failedRemoveBookmark: isAr
      ? 'تعذرت إزالة المجموعة من قائمتك.'
      : 'Failed to remove group from your list.',

    // Search Results Tab
    searchLabel: isAr ? 'البحث عن نتيجة تحليل' : 'Find a lab result',
    searchPlaceholder: isAr
      ? 'اكتب اسم المريض أو رقم الملف...'
      : 'Patient name or file number...',
    searchButton: isAr ? 'بحث' : 'Search',
    searching: isAr ? 'جارٍ البحث...' : 'Searching...',
    searchPromptTitle: isAr ? 'ابحث عن نتائجك المخبرية' : 'Search your lab results',
    searchPromptSub: isAr
      ? 'أدخل رقم الملف أو جزءاً من اسم المريض للعثور على النتيجة.'
      : 'Enter a file number or part of a patient name to locate a result.',
    noMatchesTitle: isAr ? 'لا توجد نتائج مطابقة' : 'No matching results',
    noMatchesSub: (q: string) =>
      isAr
        ? `لا توجد نتائج تطابق "${q}". تحقق من رقم الملف أو الاسم وحاول مرة أخرى.`
        : `No results matched "${q}". Double-check the file number or name and try again.`,
    resultsCount: (count: number) =>
      isAr
        ? count === 1
          ? 'نتيجة واحدة'
          : count === 2
            ? 'نتيجتان'
            : `${count} نتائج`
        : `${count} ${count === 1 ? 'result' : 'results'}`,
    searchErrorFallback: isAr ? 'تعذر البحث الآن. حاول مرة أخرى.' : 'Search failed. Please try again.',
    photosCount: (count: number) =>
      isAr ? `${count} ${count === 1 ? 'صورة' : 'صور'}` : `${count} ${count === 1 ? 'photo' : 'photos'}`,
    lockedBadge: isAr ? 'مقفل' : 'LOCKED',
    groupLockedTitle: isAr ? 'المجموعة مقفلة مؤقتاً' : 'Group Temporarily Locked',
    groupLockedDesc: isAr
      ? 'تم قفل هذه المجموعة مؤقتاً من قِبل المالك. البحث عن النتائج متوقف حالياً، يرجى المحاولة لاحقاً.'
      : 'This lab group has been temporarily locked by the owner. Result search is paused—please check back later.',

    // Barcode / Lab Pass Tab
    yourLabPass: isAr ? 'بطاقة المختبر الخاصة بك' : 'Your Lab Pass',
    sharePassHint: isAr
      ? 'شارك رمز الاستجابة السريعة أو الباركود للانضمام لهذه المجموعة كزائر.'
      : 'Show or share this QR code or barcode to join this group as a visitor.',
    code128Label: isAr ? 'باركود Code-128' : 'Code-128 barcode',
    visitorJoinCodeLabel: isAr ? 'رمز انضمام الزائر' : 'Visitor join code',
    payloadCopied: isAr ? 'تم نسخ رمز البطاقة' : 'Payload copied',
    sharePass: isAr ? 'مشاركة البطاقة' : 'Share pass',
    shareCopied: isAr ? 'تم نسخ تفاصيل المشاركة' : 'Share details copied',
    leaveGroup: isAr ? 'مغادرة المجموعة' : 'Leave group',
    leaveGroupTitle: isAr ? 'مغادرة هذه المجموعة؟' : 'Leave this group?',
    leaveGroupDesc: (groupName: string) =>
      isAr
        ? `ستفقد الوصول إلى نتائج "${groupName}". يمكنك الانضمام مجدداً في أي وقت باستخدام رمز انضمام صحيح.`
        : `You will lose access to results in "${groupName}". You can rejoin anytime with a valid join code.`,
    leaving: isAr ? 'جارٍ المغادرة...' : 'Leaving...',
    leaveConfirm: isAr ? 'نعم، مغادرة المجموعة' : 'Yes, leave group',
    leaveFailed: isAr ? 'تعذرت مغادرة المجموعة.' : 'Failed to leave group.',

    // Result Detail Sheet
    resultDetailsTitle: isAr ? 'تفاصيل النتيجة' : 'Result Details',
    fileNumberLabel: isAr ? 'رقم الملف' : 'File #',
    testDateLabel: isAr ? 'التاريخ' : 'Date',
    categoryLabel: isAr ? 'التصنيف' : 'Category',
    summaryHeading: isAr ? 'الملخص' : 'Summary',
    measuredValuesHeading: isAr ? 'القيم المقاسة' : 'Measured values',
    metricCol: isAr ? 'المؤشر' : 'Metric',
    valueCol: isAr ? 'القيمة' : 'Value',
    referenceCol: isAr ? 'المرجع' : 'Reference',
    flagCol: isAr ? 'الحالة' : 'Flag',
    reportPhotosHeading: isAr ? 'صور التقرير' : 'Report photos',
    noPhotosYet: isAr ? 'لا توجد صور مرفقة لهذه النتيجة.' : 'No photos attached to this result.',
    uploadedBy: (name: string) =>
      isAr ? `تم الرفع بواسطة ${name}` : `Uploaded by ${name}`,
    loadingAttachments: isAr ? 'جارٍ تحميل صور التقرير...' : 'Loading report photos...',
    photoLoadError: isAr
      ? 'تعذر تحميل صور التقرير. تحقق من الاتصال وحاول مرة أخرى.'
      : 'Could not load report photos. Check your connection and try again.',
    photoRenderError: isAr
      ? 'تعذر عرض هذه الصورة'
      : 'Image could not be displayed',

    // Photo Viewer Modal
    photoCounter: (idx: number, total: number) =>
      isAr ? `صورة ${idx} من ${total}` : `Photo ${idx} of ${total}`,
    zoomIn: isAr ? 'تكبير' : 'Zoom in',
    zoomOut: isAr ? 'تصغير' : 'Zoom out',
    previousPhoto: isAr ? 'الصورة السابقة' : 'Previous photo',
    nextPhoto: isAr ? 'الصورة التالية' : 'Next photo',

    // Scanner Modal
    scanPassTitle: isAr ? 'مسح QR / باركود' : 'Scan QR / Barcode',
    scannerHint: isAr
      ? 'وجّه الكاميرا نحو رمز QR أو باركود LabPass.'
      : 'Point the camera at a LabPass QR code or barcode.',
    startingCamera: isAr ? 'جارٍ تشغيل الكاميرا...' : 'Starting camera...',
    joiningGroup: isAr ? 'جارٍ الانضمام إلى المجموعة...' : 'Joining group...',
    plainBarcodeAs: isAr ? 'الباركود العادي ينضم كـ:' : 'Plain barcode joins as:',
    visitorRole: isAr ? 'زائر' : 'Visitor',
    adminRole: isAr ? 'مشرف' : 'Admin',
    scanPhoto: isAr ? 'مسح صورة' : 'Scan Photo',
    enterCodeBtn: isAr ? 'إدخال رمز' : 'Enter Code',
    noBarcodeFoundInPhoto: isAr
      ? 'لم يتم العثور على رمز QR أو باركود في هذه الصورة.'
      : 'No QR code or barcode found in that image.',
    cameraError: isAr
      ? 'تعذر الوصول إلى الكاميرا. اسمح بإذن الكاميرا أو اختر صورة أو أدخل الرمز يدوياً.'
      : 'Unable to access camera. Allow camera permission, pick a photo, or enter the code manually.',
    scanJoinFailed: isAr
      ? 'تعذر الانضمام بهذه البطاقة. تأكد من صحة الرمز وحاول مرة أخرى.'
      : 'Could not join with that pass. Please check the code and try again.',

    // Enter Code Modal
    enterCodeModalTitle: isAr ? 'إدخال رمز المجموعة' : 'Enter Group Code',
    enterCodeModalSubPrefix: isAr
      ? 'ألصق رمز انضمام أو نص QR مثل'
      : 'Paste a code or full QR payload like',
    visitorPassToggle: isAr ? 'بطاقة زائر' : 'Visitor Pass',
    adminInviteToggle: isAr ? 'دعوة مشرف' : 'Admin Invite',
    codeLabelVisitor: isAr ? 'رمز انضمام الزائر' : 'Visitor join code',
    codeLabelAdmin: isAr ? 'رمز دعوة المشرف' : 'Admin invite code',
    codePlaceholder: isAr ? 'مثال: ABCD1234' : 'e.g. ABCD1234',
    joinAsVisitor: isAr ? 'انضمام كزائر' : 'Join as Visitor',
    joinAsAdmin: isAr ? 'انضمام كمشرف' : 'Join as Admin',
    joining: isAr ? 'جارٍ الانضمام...' : 'Joining...',
    invalidCodeError: isAr ? 'الرجاء إدخال رمز صحيح.' : 'Please enter a valid code.',
    joinFailedError: isAr
      ? 'تعذر الانضمام بهذه البطاقة. تحقق من الرمز وحاول مرة أخرى.'
      : 'Failed to join with that code. Check the code and try again.',

    // Announcements Modal
    announcementsTitle: isAr ? 'الإعلانات' : 'Announcements',
    announcementsSubtitleVisitor: isAr
      ? 'آخر التنبيهات والتحديثات من إدارة LabPass.'
      : 'Latest notices and updates from LabPass.',
    loadingAnnouncements: isAr ? 'جارٍ تحميل الإعلانات...' : 'Loading announcements...',
    noAnnouncementsTitle: isAr ? 'لا توجد إعلانات حالياً' : 'No announcements yet',
    noAnnouncementsSub: isAr
      ? 'ستظهر هنا التحديثات والتنبيهات المهمة فور نشرها.'
      : 'Important updates and notices will appear here when published.',
    fromSender: (name: string) => (isAr ? `من ${name}` : `From ${name}`),
    announcementsError: isAr
      ? 'تعذر تحميل الإعلانات حالياً.'
      : 'Unable to load announcements right now.',

    // Patient timeline, doctor notes, profile & PDF
    doctorRole: isAr ? 'طبيب' : 'Doctor',
    doctorInviteToggle: isAr ? 'دعوة طبيب' : 'Doctor Pass',
    codeLabelDoctor: isAr ? 'رمز انضمام الطبيب' : 'Doctor invite code',
    joinAsDoctor: isAr ? 'انضمام كطبيب' : 'Join as Doctor',
    visitsCount: (count: number) =>
      isAr
        ? count === 1
          ? 'زيارة واحدة'
          : count === 2
            ? 'زيارتان'
            : `${count} زيارات`
        : `${count} ${count === 1 ? 'visit' : 'visits'}`,
    latestVisit: isAr ? 'أحدث زيارة' : 'Latest visit',
    visitHistory: isAr ? 'سجل الزيارات (الأحدث أولاً)' : 'Visit history (newest first)',
    trendChartTitle: isAr ? 'مخطط تطور القيم' : 'Metric Trend Chart',
    printReport: isAr ? 'طباعة / PDF' : 'Print / PDF',
    doctorReportHeading: isAr ? 'تقرير وملاحظات الطبيب' : 'Doctor Report & Notes',
    noDoctorNotesYet: isAr
      ? 'لا توجد ملاحظات من الطبيب لهذا التقرير بعد.'
      : 'No doctor report notes for this result yet.',
    viewDoctorProfile: isAr ? 'عرض معلومات الطبيب' : 'View doctor profile',
    doctorProfileTitle: isAr ? 'معلومات الطبيب' : 'Doctor Profile',
    jobTitleLabel: isAr ? 'العنوان الوظيفي' : 'Job Title',
    specialtyLabel: isAr ? 'الاختصاص' : 'Specialty',
    graduationYearLabel: isAr ? 'سنة التخرج' : 'Graduation Year',
    universityLabel: isAr ? 'الكلية / الجامعة' : 'College / University',
    usernameLabel: isAr ? 'اسم المستخدم' : 'Username',
    privacyNoteNoEmail: isAr
      ? 'لا يتم عرض البريد الإلكتروني للحفاظ على الخصوصية.'
      : 'Email address is kept private.',
    criticalAlertBadge: isAr ? 'نتيجة حرجة' : 'Critical Alert',
    mentionBadge: isAr ? 'إشارة إليك' : 'Mention',
  };
}
