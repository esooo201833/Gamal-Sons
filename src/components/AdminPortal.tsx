import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Download,
  ImagePlus,
  LogOut,
  Play,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import type { Language } from '../i18n/translations'
import {
  isProductCategory,
  isProductSubcategory,
  type Product,
  type ProductSubcategory,
} from '../data/products'
import { isFacebookVideoUrl, type SiteContent, type SiteSettings, type TranslationKey } from '../data/site-content'
import { backendFetch, clearAdminSessionToken, setAdminSessionToken } from '../lib/backend'
import '../Admin.css'

type Props = {
  siteContent: SiteContent
  onSaved: (content: SiteContent) => void
}

type AdminTab = 'overview' | 'products' | 'reviews' | 'links' | 'copy' | 'account'

const languageNames: Record<Language, string> = {
  ar: 'العربية',
  en: 'English',
  fr: 'Français',
}

const emptyLocalizedLabel = (): Record<Language, string> => ({ ar: '', en: '', fr: '' })

const siteFields: { key: keyof SiteSettings; label: string; group: 'brand' | 'links' | 'address' }[] = [
  { key: 'brandName', label: 'اسم العلامة بالإنجليزية', group: 'brand' },
  { key: 'brandNameArabic', label: 'اسم العلامة بالعربية', group: 'brand' },
  { key: 'brandLogoUrl', label: 'رابط الشعار', group: 'brand' },
  { key: 'whatsappDisplayNumber', label: 'رقم واتساب الظاهر', group: 'links' },
  { key: 'whatsappUrl', label: 'رابط واتساب المباشر', group: 'links' },
  { key: 'whatsappGroupUrl', label: 'رابط مجموعة واتساب', group: 'links' },
  { key: 'facebookUrl', label: 'رابط فيسبوك', group: 'links' },
  { key: 'telegramUrl', label: 'رابط تليجرام', group: 'links' },
  { key: 'googleMapsUrl', label: 'رابط خرائط Google', group: 'links' },
  { key: 'addressArabic', label: 'العنوان بالعربية', group: 'address' },
  { key: 'addressEnglish', label: 'العنوان بالإنجليزية', group: 'address' },
  { key: 'addressFrench', label: 'العنوان بالفرنسية', group: 'address' },
]

function messageFrom(response: Response, body: unknown): string {
  if (
    body !== null &&
    typeof body === 'object' &&
    'message' in body &&
    typeof body.message === 'string'
  ) {
    return body.message
  }
  return response.ok ? 'تعذر إتمام العملية.' : `تعذر إتمام العملية (${response.status}).`
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    throw new Error('استجابة الخادم غير صالحة.')
  }
}

async function getImageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة من جهازك.'))
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('تعذر قراءة الصورة من جهازك.'))
    }
    reader.readAsDataURL(file)
  })
}

async function getImageDimensions(file: File): Promise<{ width: number; height: number }> {
  const imageUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    const loaded = new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('ملف الصورة غير صالح.'))
    })
    image.src = imageUrl
    await loaded
    return { width: image.naturalWidth, height: image.naturalHeight }
  } finally {
    URL.revokeObjectURL(imageUrl)
  }
}

async function getRemoteImageDimensions(imageUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      if (image.naturalWidth > 0 && image.naturalHeight > 0) {
        resolve({ width: image.naturalWidth, height: image.naturalHeight })
      } else {
        reject(new Error('أبعاد الصورة غير صالحة.'))
      }
    }
    image.onerror = () => reject(new Error('تعذر تحميل الصورة من الرابط.'))
    image.src = imageUrl
  })
}

function translationLabel(key: TranslationKey): string {
  return key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)
}

export default function AdminPortal({ siteContent, onSaved }: Props) {
  const [isOpen, setIsOpen] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)
  const [checkingSession, setCheckingSession] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<AdminTab>('overview')
  const [draft, setDraft] = useState<SiteContent>(() => structuredClone(siteContent))
  const [language, setLanguage] = useState<Language>('ar')
  const [copySearch, setCopySearch] = useState('')
  const [productSearch, setProductSearch] = useState('')
  const [visibleProductCount, setVisibleProductCount] = useState(60)
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [accountNotice, setAccountNotice] = useState('')
  const [uploadingProduct, setUploadingProduct] = useState<string | null>(null)
  const [importingProducts, setImportingProducts] = useState(false)
  const [productImportNotice, setProductImportNotice] = useState('')
  const [newModelCode, setNewModelCode] = useState('')
  const [newModelCategory, setNewModelCategory] = useState<Product['category']>('abaya')
  const [newModelSubcategory, setNewModelSubcategory] = useState<ProductSubcategory | ''>('')
  const [newCategoryLabel, setNewCategoryLabel] = useState<Record<Language, string>>(emptyLocalizedLabel)
  const [newSubcategoryLabels, setNewSubcategoryLabels] = useState<Record<string, Record<Language, string>>>({})
  const [newModelFile, setNewModelFile] = useState<File | null>(null)
  const [newReviewVideoUrl, setNewReviewVideoUrl] = useState('')

  useEffect(() => {
    if (!isOpen) return
    let active = true
    backendFetch('/api/admin/session')
      .then(async (response) => {
        const body = await readJson(response)
        if (!response.ok) throw new Error(messageFrom(response, body))
        return body
      })
      .then((body: unknown) => {
        if (active && body !== null && typeof body === 'object' && 'authenticated' in body) {
          if (body.authenticated === true) {
            if ('username' in body && typeof body.username === 'string') {
              setUsername(body.username)
            }
            return backendFetch('/api/site')
              .then(async (response) => {
                const content = await readJson(response)
                if (!response.ok) throw new Error(messageFrom(response, content))
                if (active && content !== null) {
                  const savedContent = content as SiteContent
                  setDraft(structuredClone(savedContent))
                }
                if (active) setAuthenticated(true)
              })
          }
          setAuthenticated(false)
        }
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'تعذر التحقق من جلسة الدخول.')
      })
      .finally(() => {
        if (active) setCheckingSession(false)
      })
    return () => {
      active = false
    }
  }, [isOpen])

  const filteredTranslationKeys = useMemo(() => {
    const query = copySearch.trim().toLocaleLowerCase()
    const keys = Object.keys(draft.translations[language]) as TranslationKey[]
    if (!query) return keys
    return keys.filter((key) => (
      translationLabel(key).toLocaleLowerCase().includes(query) ||
      draft.translations[language][key].toLocaleLowerCase().includes(query)
    ))
  }, [copySearch, draft.translations, language])

  const updateSiteField = (key: keyof SiteSettings, value: string) => {
    setDraft((current) => ({ ...current, site: { ...current.site, [key]: value } }))
  }

  const updateProduct = (id: string, changes: Partial<Product>) => {
    setDraft((current) => ({
      ...current,
      products: current.products.map((product) => {
        if (product.id !== id) return product
        const updated = { ...product, ...changes }
        if ('modelCode' in changes) {
          updated.modelCodeStatus = updated.modelCode ? 'verified' : 'needs-review'
        }
        return updated
      }),
    }))
  }

  const updateCategoryLabel = (id: string, language: Language, value: string) => {
    setDraft((current) => ({
      ...current,
      categories: current.categories.map((category) => category.id === id
        ? { ...category, label: { ...category.label, [language]: value } }
        : category),
    }))
  }

  const updateSubcategoryLabel = (categoryId: string, subcategoryId: string, language: Language, value: string) => {
    setDraft((current) => ({
      ...current,
      categories: current.categories.map((category) => category.id === categoryId
        ? {
            ...category,
            subcategories: category.subcategories.map((subcategory) => subcategory.id === subcategoryId
              ? { ...subcategory, label: { ...subcategory.label, [language]: value } }
              : subcategory),
          }
        : category),
    }))
  }

  const addCategory = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (Object.values(newCategoryLabel).some((label) => !label.trim())) {
      setError('أدخل اسم الفئة باللغات الثلاث.')
      return
    }
    const category: SiteContent['categories'][number] = {
      id: `category-${crypto.randomUUID()}`,
      label: {
        ar: newCategoryLabel.ar.trim(),
        en: newCategoryLabel.en.trim(),
        fr: newCategoryLabel.fr.trim(),
      },
      subcategories: [],
    }
    setDraft((current) => ({ ...current, categories: [...current.categories, category] }))
    setNewCategoryLabel(emptyLocalizedLabel())
    setError('')
  }

  const addSubcategory = (categoryId: string) => {
    const label = newSubcategoryLabels[categoryId] ?? emptyLocalizedLabel()
    if (Object.values(label).some((value) => !value.trim())) {
      setError('أدخل اسم القسم باللغات الثلاث.')
      return
    }
    const subcategory: SiteContent['categories'][number]['subcategories'][number] = {
      id: `section-${crypto.randomUUID()}`,
      label: { ar: label.ar.trim(), en: label.en.trim(), fr: label.fr.trim() },
    }
    setDraft((current) => ({
      ...current,
      categories: current.categories.map((category) => category.id === categoryId
        ? { ...category, subcategories: [...category.subcategories, subcategory] }
        : category),
    }))
    setNewSubcategoryLabels((current) => ({ ...current, [categoryId]: emptyLocalizedLabel() }))
    setError('')
  }

  const removeCategory = (categoryId: string) => {
    if (draft.categories.length <= 1) {
      setError('يجب الإبقاء على فئة واحدة على الأقل.')
      return
    }
    if (draft.products.some((product) => product.category === categoryId)) {
      setError('انقل موديلات الفئة إلى فئة أخرى قبل حذفها.')
      return
    }
    const categories = draft.categories.filter((category) => category.id !== categoryId)
    if (newModelCategory === categoryId && categories[0]) setNewModelCategory(categories[0].id)
    setDraft((current) => ({ ...current, categories }))
    setError('')
  }

  const removeSubcategory = (categoryId: string, subcategoryId: string) => {
    if (draft.products.some((product) => product.category === categoryId && product.subcategory === subcategoryId)) {
      setError('انقل الموديلات إلى قسم آخر قبل حذف هذا القسم.')
      return
    }
    setDraft((current) => ({
      ...current,
      categories: current.categories.map((category) => category.id === categoryId
        ? { ...category, subcategories: category.subcategories.filter((subcategory) => subcategory.id !== subcategoryId) }
        : category),
    }))
    setError('')
  }

  const uploadProductImage = async (file: File): Promise<{ image: string; width: number; height: number }> => {
    if (file.size > 3 * 1024 * 1024) throw new Error('يجب ألا يتجاوز حجم الصورة 3 ميجابايت.')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('اختر صورة بصيغة JPG أو PNG أو WebP.')
    }

    const dimensions = await getImageDimensions(file)
    const image = await getImageDataUrl(file)
    const response = await backendFetch('/api/admin/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image }),
    })
    const body = await readJson(response)
    if (!response.ok || body === null || typeof body !== 'object' || !('image' in body) || typeof body.image !== 'string') {
      throw new Error(messageFrom(response, body))
    }
    return { image: body.image, ...dimensions }
  }

  const handleProductImage = async (id: string, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    setError('')
    setUploadingProduct(id)
    try {
      const image = await uploadProductImage(file)
      updateProduct(id, image)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'تعذر رفع الصورة.')
    } finally {
      setUploadingProduct(null)
    }
  }

  const handleBrandLogoImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    setError('')
    setUploadingProduct('brand-logo')
    try {
      const image = await uploadProductImage(file)
      updateSiteField('brandLogoUrl', image.image)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'تعذر رفع الشعار.')
    } finally {
      setUploadingProduct(null)
    }
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    if (!isProductCategory(newModelCategory, draft.categories)) {
      setError('اختر فئة صالحة للموديل.')
      return
    }
    if (!newModelFile) {
      setError('اختر صورة للموديل قبل إضافته.')
      return
    }

    setSaving(true)
    setError('')
    try {
      const image = await uploadProductImage(newModelFile)
      const modelCode = newModelCode.trim() || null
      const product: Product = {
        id: `model-${crypto.randomUUID()}`,
        ...image,
        modelCode,
        modelCodeStatus: modelCode ? 'verified' : 'needs-review',
        category: newModelCategory,
        subcategory: newModelSubcategory || null,
      }
      setDraft((current) => ({ ...current, products: [product, ...current.products] }))
      setNewModelCode('')
      setNewModelSubcategory('')
      setNewModelFile(null)
      form.reset()
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'تعذر إضافة الموديل.')
    } finally {
      setSaving(false)
    }
  }

  const downloadProductTemplate = async () => {
    setError('')
    const exampleCategory = draft.categories[0]
    const exampleSubcategory = exampleCategory?.subcategories[0]
    try {
      const { default: writeXlsxFile } = await import('write-excel-file/browser')
      const workbook = await writeXlsxFile([
        [
          { value: 'كود الموديل', fontWeight: 'bold' },
          { value: 'الفئة (id)', fontWeight: 'bold' },
          { value: 'القسم (id)', fontWeight: 'bold' },
          { value: 'رابط الصورة', fontWeight: 'bold' },
        ],
        [
          'مثال-248',
          exampleCategory?.id ?? '',
          exampleSubcategory?.id ?? '',
          'https://example.com/product-248.jpg',
        ],
      ], {
        sheet: 'المنتجات',
        rightToLeft: true,
        columns: [{ width: 22 }, { width: 22 }, { width: 22 }, { width: 48 }],
      })
      await workbook.toFile('نموذج-استيراد-المنتجات.xlsx')
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : 'تعذر تنزيل نموذج Excel.')
    }
  }

  const importProductsFromSheet = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    setError('')
    setProductImportNotice('')
    if (!file.name.toLocaleLowerCase().endsWith('.xlsx')) {
      setError('اختر ملف Excel بصيغة xlsx.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('يجب ألا يتجاوز حجم ملف Excel خمسة ميجابايت.')
      return
    }

    setImportingProducts(true)
    try {
      const { readSheet } = await import('read-excel-file/browser')
      const rows = await readSheet(file)
      if (rows.length < 2) throw new Error('الملف لا يحتوي على صفوف منتجات.')

      const headers = rows[0].map((cell) =>
        typeof cell === 'string' ? cell.trim().toLocaleLowerCase() : '',
      )
      const columnIndex = (names: string[]) => headers.findIndex((header) => names.includes(header))
      const modelCodeColumn = columnIndex(['كود الموديل', 'modelcode', 'model code'])
      const categoryColumn = columnIndex(['الفئة (id)', 'الفئة', 'category'])
      const subcategoryColumn = columnIndex(['القسم (id)', 'القسم', 'subcategory'])
      const imageColumn = columnIndex(['رابط الصورة', 'imageurl', 'image url'])

      if (modelCodeColumn < 0 || categoryColumn < 0 || imageColumn < 0) {
        throw new Error('تأكد من وجود أعمدة «كود الموديل» و«الفئة (id)» و«رابط الصورة» في الصف الأول.')
      }

      const productRows = rows.slice(1).flatMap((row, index) => {
        const values = row.map((cell) => String(cell ?? '').trim())
        if (values.every((value) => !value)) return []

        const rowNumber = index + 2
        const modelCode = values[modelCodeColumn] || null
        const category = values[categoryColumn]
        const subcategory = subcategoryColumn < 0 ? '' : values[subcategoryColumn]
        const rawImageUrl = values[imageColumn]
        if (!category || !isProductCategory(category, draft.categories)) {
          throw new Error(`الفئة غير صحيحة في الصف ${rowNumber}. استخدم معرّف فئة موجودًا.`)
        }
        if (subcategory && !isProductSubcategory(category, subcategory, draft.categories)) {
          throw new Error(`القسم غير صحيح في الصف ${rowNumber} أو لا يتبع الفئة المحددة.`)
        }
        let imageUrl: URL
        try {
          imageUrl = new URL(rawImageUrl)
        } catch {
          throw new Error(`رابط الصورة غير صالح في الصف ${rowNumber}.`)
        }
        if (imageUrl.protocol !== 'https:' || imageUrl.username || imageUrl.password) {
          throw new Error(`يجب أن يكون رابط الصورة آمنًا ويبدأ بـ https:// في الصف ${rowNumber}.`)
        }
        return [{
          rowNumber,
          modelCode,
          category,
          subcategory: subcategory || null,
          imageUrl: imageUrl.toString(),
        }]
      })

      if (productRows.length === 0) throw new Error('لم يتم العثور على منتجات لاستيرادها.')
      if (productRows.length > 15000) throw new Error('يمكن استيراد 15000 موديل كحد أقصى في المرة الواحدة.')

      const importedProducts: Product[] = []
      for (let offset = 0; offset < productRows.length; offset += 8) {
        const batch = await Promise.all(productRows.slice(offset, offset + 8).map(async (row) => {
          try {
            const dimensions = await getRemoteImageDimensions(row.imageUrl)
            return {
              id: `model-${crypto.randomUUID()}`,
              image: row.imageUrl,
              ...dimensions,
              modelCode: row.modelCode,
              modelCodeStatus: row.modelCode ? 'verified' as const : 'needs-review' as const,
              category: row.category,
              subcategory: row.subcategory,
            }
          } catch {
            throw new Error(`تعذر تحميل صورة الصف ${row.rowNumber}. تأكد أن الرابط مباشر ومتاح للعامة.`)
          }
        }))
        importedProducts.push(...batch)
      }

      setDraft((current) => ({ ...current, products: [...importedProducts, ...current.products] }))
      setProductImportNotice(`تم تجهيز ${importedProducts.length} موديل. اضغط «حفظ التعديلات» لنشرها.`)
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'تعذر استيراد ملف Excel.')
    } finally {
      setImportingProducts(false)
    }
  }

  const removeProduct = (id: string) => {
    setDraft((current) => ({
      ...current,
      products: current.products.filter((product) => product.id !== id),
    }))
  }

  const toggleProductSelection = (id: string) => {
    setSelectedProductIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const removeSelectedProducts = () => {
    if (selectedProductIds.size === 0) return
    if (!window.confirm(`حذف ${selectedProductIds.size} موديل محدد؟ لن يظهر الحذف للزوار إلا بعد الضغط على «حفظ التعديلات».`)) return
    setDraft((current) => ({
      ...current,
      products: current.products.filter((product) => !selectedProductIds.has(product.id)),
    }))
    setSelectedProductIds(new Set())
  }

  const addReviewVideo = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const videoUrl = newReviewVideoUrl.trim()
    if (!isFacebookVideoUrl(videoUrl)) {
      setError('أدخل رابط فيديو صالحًا من Facebook يبدأ بـ https://.')
      return
    }
    if (draft.reviewVideos.includes(videoUrl)) {
      setError('هذا الفيديو موجود بالفعل في القائمة.')
      return
    }
    if (draft.reviewVideos.length >= 50) {
      setError('يمكن إضافة 50 فيديو كحد أقصى.')
      return
    }

    setError('')
    setDraft((current) => ({ ...current, reviewVideos: [...current.reviewVideos, videoUrl] }))
    setNewReviewVideoUrl('')
  }

  const removeReviewVideo = (videoUrl: string) => {
    setDraft((current) => ({
      ...current,
      reviewVideos: current.reviewVideos.filter((video) => video !== videoUrl),
    }))
  }

  const saveChanges = async () => {
    setSaving(true)
    setError('')
    try {
      const response = await backendFetch('/api/admin/content', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      })
      const body = await readJson(response)
      if (!response.ok) throw new Error(messageFrom(response, body))
      const savedContent = body as SiteContent
      setDraft(structuredClone(savedContent))
      onSaved(savedContent)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'تعذر حفظ تعديلات الموقع.')
    } finally {
      setSaving(false)
    }
  }

  const saveAccountSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setAccountNotice('')
    if (newPassword !== confirmNewPassword) {
      setError('تأكيد كلمة المرور غير مطابق.')
      return
    }

    setSaving(true)
    try {
      const response = await backendFetch('/api/admin/account', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword,
          username,
          password: newPassword,
          confirmPassword: confirmNewPassword,
        }),
      })
      const body = await readJson(response)
      if (!response.ok) throw new Error(messageFrom(response, body))
      if (body === null || typeof body !== 'object' ||
        !('token' in body) || typeof body.token !== 'string' ||
        !('username' in body) || typeof body.username !== 'string') {
        throw new Error('استجابة تحديث الحساب غير صالحة.')
      }
      setAdminSessionToken(body.token)
      setUsername(body.username)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmNewPassword('')
      setAccountNotice('تم تحديث اسم المستخدم وكلمة المرور بنجاح.')
    } catch (accountError) {
      setError(accountError instanceof Error ? accountError.message : 'تعذر تحديث بيانات الحساب.')
    } finally {
      setSaving(false)
    }
  }

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setCheckingSession(true)
    try {
      const response = await backendFetch('/api/admin/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password: password.trim() }),
      })
      const body = await readJson(response)
      if (!response.ok) throw new Error(messageFrom(response, body))
      if (body === null || typeof body !== 'object' || !('token' in body) || typeof body.token !== 'string') {
        throw new Error('استجابة تسجيل الدخول غير صالحة.')
      }
      setAdminSessionToken(body.token)
      const contentResponse = await backendFetch('/api/site')
      const content = await readJson(contentResponse)
      if (!contentResponse.ok) throw new Error(messageFrom(contentResponse, content))
      const savedContent = content === null ? siteContent : content as SiteContent
      setDraft(structuredClone(savedContent))
      onSaved(savedContent)
      setPassword('')
      setAuthenticated(true)
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'تعذر تسجيل الدخول.')
    } finally {
      setCheckingSession(false)
    }
  }

  const logout = async () => {
    setError('')
    try {
      const response = await backendFetch('/api/admin/session', {
        method: 'DELETE',
      })
      const body = await readJson(response)
      if (!response.ok) throw new Error(messageFrom(response, body))
      setAuthenticated(false)
      clearAdminSessionToken()
      setUsername('')
      setPassword('')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmNewPassword('')
      setAccountNotice('')
      setTab('overview')
    } catch (logoutError) {
      setError(logoutError instanceof Error ? logoutError.message : 'تعذر تسجيل الخروج.')
    }
  }

  const closePanel = () => {
    setIsOpen(false)
    setError('')
    setPassword('')
    setCurrentPassword('')
    setNewPassword('')
    setConfirmNewPassword('')
    setAccountNotice('')
  }

  const openPanel = () => {
    setError('')
    setCheckingSession(true)
    setIsOpen(true)
  }

  return (
    <>
      <div className="footer-admin-entry">
        <span>إدارة محتوى الموقع</span>
        <button type="button" onClick={openPanel}>
          <ShieldCheck size={15} aria-hidden="true" />
          دخول الإدارة
        </button>
      </div>

      {isOpen && (
        <div className="admin-overlay" dir="rtl">
          <section className={`admin-window ${authenticated ? 'admin-window-full' : ''}`} role="dialog" aria-modal="true" aria-labelledby="admin-title">
            <header className="admin-topbar">
              <a className="admin-mark" href="/" onClick={closePanel} aria-label="العودة للموقع">
                <img src="/assets/brand/awlad-gamal-logo-transparent.webp" alt="" />
                <span><strong>أولاد جمال</strong><small>إدارة الموقع</small></span>
              </a>
              <div className="admin-topbar-actions">
                {authenticated && (
                  <button className="admin-logout" type="button" onClick={logout}>
                    <LogOut size={15} aria-hidden="true" /> تسجيل الخروج
                  </button>
                )}
                <button className="admin-close" type="button" onClick={closePanel} aria-label="إغلاق لوحة الإدارة">
                  <X size={20} aria-hidden="true" />
                </button>
              </div>
            </header>

            {checkingSession && !authenticated ? (
              <div className="admin-loading" role="status">جارٍ التحقق من جلسة الإدارة…</div>
            ) : authenticated ? (
              <div className="admin-layout">
                <aside className="admin-sidebar">
                  <p className="admin-sidebar-label">إدارة المحتوى</p>
                  {([
                    ['overview', 'نظرة عامة'],
                    ['products', 'الموديلات'],
                    ['reviews', 'تقييمات العملاء'],
                    ['links', 'الروابط والعنوان'],
                    ['copy', 'النصوص والترجمات'],
                    ['account', 'إعدادات الحساب'],
                  ] as const).map(([id, label]) => (
                    <button className={tab === id ? 'is-active' : ''} type="button" key={id} onClick={() => setTab(id)}>
                      <span>{label}</span><ChevronDown size={14} aria-hidden="true" />
                    </button>
                  ))}
                  <div className="admin-sidebar-foot">
                    <ShieldCheck size={17} aria-hidden="true" />
                    <span>اتصال آمن<br /><small>التعديلات تحفظ لجميع الزوار</small></span>
                  </div>
                </aside>

                <main className="admin-main">
                  <div className="admin-content-heading">
                    <div>
                      <p className="admin-kicker">لوحة التحكم · أولاد جمال</p>
                      <h1 id="admin-title">
                        {tab === 'overview' ? 'أهلاً بك في لوحة الإدارة' :
                          tab === 'products' ? 'كتالوج الموديلات' :
                            tab === 'reviews' ? 'تقييمات العملاء' :
                            tab === 'links' ? 'بيانات التواصل والموقع' :
                              tab === 'account' ? 'إعدادات الحساب' : 'محتوى الموقع'}
                      </h1>
                    </div>
                    {tab !== 'account' && (
                      <button className="admin-save" type="button" onClick={saveChanges} disabled={saving || importingProducts}>
                        {saving ? <span className="admin-spinner" /> : <Save size={16} aria-hidden="true" />}
                        {saving ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}
                      </button>
                    )}
                  </div>

                  {error && <div className="admin-alert" role="alert">{error}</div>}

                  {tab === 'account' && (
                    <section className="admin-section-content">
                      <div className="admin-section-intro">
                        <div><h2>تغيير بيانات الدخول</h2><p>أدخل كلمة المرور الحالية لتأكيد هويتك. كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف.</p></div>
                      </div>
                      <form className="admin-fields-card" onSubmit={saveAccountSettings}>
                        <div className="admin-settings-grid">
                          <label>اسم المستخدم الجديد<input autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} dir="ltr" value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={120} required /></label>
                          <label>كلمة المرور الحالية<input autoComplete="current-password" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} maxLength={200} required /></label>
                          <label>كلمة المرور الجديدة<input autoComplete="new-password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} maxLength={200} required /></label>
                          <label>تأكيد كلمة المرور الجديدة<input autoComplete="new-password" type="password" value={confirmNewPassword} onChange={(event) => setConfirmNewPassword(event.target.value)} minLength={8} maxLength={200} required /></label>
                        </div>
                        {accountNotice && <p className="admin-account-notice" role="status">{accountNotice}</p>}
                        <button className="admin-save admin-account-submit" type="submit" disabled={saving}>
                          {saving ? <span className="admin-spinner" /> : <Save size={16} aria-hidden="true" />}
                          {saving ? 'جارٍ تحديث الحساب…' : 'حفظ بيانات الحساب'}
                        </button>
                      </form>
                    </section>
                  )}

                  {tab === 'overview' && (
                    <div className="admin-overview">
                      <article className="admin-welcome-card">
                        <div className="admin-welcome-icon"><ShieldCheck size={23} /></div>
                        <div><h2>تحكم كامل في موقعك</h2><p>عدّل الموديلات والنصوص وروابط التواصل، ثم احفظ ليظهر التغيير لكل الزوار.</p></div>
                      </article>
                      <div className="admin-stat-grid">
                        <article><span>موديل في الكتالوج</span><strong>{draft.products.length}</strong><small>عبايات وإسدالات</small></article>
                        <article><span>فيديو تقييمات العملاء</span><strong>{draft.reviewVideos.length}</strong><small>فيديو من Facebook</small></article>
                        <article><span>لغات الموقع</span><strong>03</strong><small>العربية والإنجليزية والفرنسية</small></article>
                        <article><span>روابط التواصل</span><strong>05</strong><small>واتساب وفيسبوك وتليجرام والخرائط</small></article>
                      </div>
                      <div className="admin-quick-actions">
                        <button type="button" onClick={() => setTab('products')}><ImagePlus size={19} /><span><strong>إدارة الموديلات</strong><small>إضافة الصور أو تعديل الكتالوج</small></span><ArrowUpRight size={16} /></button>
                        <button type="button" onClick={() => setTab('reviews')}><Play size={19} /><span><strong>تقييمات العملاء</strong><small>إدارة فيديوهات وآراء العملاء</small></span><ArrowUpRight size={16} /></button>
                        <button type="button" onClick={() => setTab('copy')}><span className="admin-quick-type">Aa</span><span><strong>تعديل النصوص</strong><small>كل النصوص باللغات الثلاث</small></span><ArrowUpRight size={16} /></button>
                        <button type="button" onClick={() => setTab('links')}><ArrowUpRight size={19} /><span><strong>تحديث بيانات التواصل</strong><small>الأرقام والعناوين والروابط</small></span><ArrowUpRight size={16} /></button>
                      </div>
                      <p className="admin-save-note"><Check size={15} /> لن تظهر أي تعديلات للزوار قبل الضغط على «حفظ التعديلات».</p>
                    </div>
                  )}

                  {tab === 'products' && (
                    <div className="admin-section-content">
                      <div className="admin-section-intro">
                        <div><h2>الفئات والأقسام والموديلات</h2><p>أدر الفئات وأقسام كل فئة منفردة، ثم اربط كل موديل بتصنيفه المناسب.</p></div>
                        <span className="admin-count">{draft.products.length} موديل</span>
                      </div>

                      <section className="admin-category-manager" aria-label="إدارة الفئات والأقسام">
                        <h3>الفئات والأقسام الحالية</h3>
                        {draft.categories.map((category) => (
                          <details className="admin-category-card" key={category.id}>
                            <summary className="admin-category-summary">
                              <span className="admin-category-summary-copy">
                                <strong>{category.label.ar || 'فئة بدون اسم'}</strong>
                                <code>{category.id}</code>
                              </span>
                              <span className="admin-category-summary-meta">
                                {category.subcategories.length} قسم
                                <ChevronDown size={16} aria-hidden="true" />
                              </span>
                            </summary>
                            <div className="admin-category-body">
                              <div className="admin-category-heading">
                                <div className="admin-localized-fields">
                                  {(['ar', 'en', 'fr'] as const).map((locale) => (
                                    <label key={locale}>{`اسم الفئة · ${languageNames[locale]}`}<input value={category.label[locale]} onChange={(event) => updateCategoryLabel(category.id, locale, event.target.value)} /></label>
                                  ))}
                                </div>
                                <button className="admin-delete-product" type="button" onClick={() => removeCategory(category.id)} aria-label={`حذف الفئة ${category.label.ar}`}><Trash2 size={16} /></button>
                              </div>
                              <div className="admin-subcategory-list">
                                {category.subcategories.map((subcategory) => (
                                  <div className="admin-subcategory-row" key={subcategory.id}>
                                    <div className="admin-localized-fields">
                                      {(['ar', 'en', 'fr'] as const).map((locale) => (
                                        <label key={locale}>{`اسم القسم · ${languageNames[locale]}`}<input value={subcategory.label[locale]} onChange={(event) => updateSubcategoryLabel(category.id, subcategory.id, locale, event.target.value)} /></label>
                                      ))}
                                    </div>
                                    <button className="admin-delete-product" type="button" onClick={() => removeSubcategory(category.id, subcategory.id)} aria-label={`حذف القسم ${subcategory.label.ar}`}><Trash2 size={16} /></button>
                                  </div>
                                ))}
                              </div>
                              <div className="admin-add-subcategory">
                                <div className="admin-localized-fields">
                                  {(['ar', 'en', 'fr'] as const).map((locale) => (
                                    <label key={locale}>{`قسم جديد · ${languageNames[locale]}`}<input value={newSubcategoryLabels[category.id]?.[locale] ?? ''} onChange={(event) => setNewSubcategoryLabels((current) => ({ ...current, [category.id]: { ...(current[category.id] ?? emptyLocalizedLabel()), [locale]: event.target.value } }))} /></label>
                                  ))}
                                </div>
                                <button className="admin-add-product" type="button" onClick={() => addSubcategory(category.id)}><Plus size={15} /> إضافة قسم</button>
                              </div>
                            </div>
                          </details>
                        ))}
                        <form className="admin-new-category" onSubmit={addCategory}>
                          <h4>إضافة فئة جديدة</h4>
                          <div className="admin-localized-fields">
                            {(['ar', 'en', 'fr'] as const).map((locale) => (
                              <label key={locale}>{`اسم الفئة · ${languageNames[locale]}`}<input value={newCategoryLabel[locale]} onChange={(event) => setNewCategoryLabel((current) => ({ ...current, [locale]: event.target.value }))} /></label>
                            ))}
                          </div>
                          <button className="admin-add-product" type="submit"><Plus size={15} /> إضافة فئة</button>
                        </form>
                      </section>

                      <section className="admin-bulk-products">
                        <div>
                          <h3>إضافة موديلات من ملف Excel</h3>
                          <p>ارفع ملف Excel بصيغة xlsx يحتوي على بيانات الموديلات وروابط صور مباشرة وآمنة.</p>
                        </div>
                        <div className="admin-bulk-product-actions">
                          <label className={`admin-file-input${importingProducts || saving ? ' is-disabled' : ''}`}>
                            <Upload size={15} />
                            {importingProducts ? 'جارٍ استيراد الموديلات…' : 'اختيار ملف Excel'}
                            <input type="file" accept=".xlsx" disabled={importingProducts || saving} onChange={(event) => void importProductsFromSheet(event)} />
                          </label>
                          <button className="admin-add-product admin-template-button" type="button" onClick={() => void downloadProductTemplate()}>
                            <Download size={15} /> تنزيل نموذج Excel
                          </button>
                        </div>
                        <p className="admin-bulk-product-help">الأعمدة المطلوبة: كود الموديل، الفئة (id)، رابط الصورة. القسم (id) اختياري. استبدل رابط الصورة التجريبي برابط صورة مباشر، ثم احفظ التعديلات.</p>
                        <details className="admin-bulk-product-categories">
                          <summary>عرض معرّفات الفئات والأقسام</summary>
                          <ul>
                            {draft.categories.map((category) => (
                              <li key={category.id}>
                                <code>{category.id}</code> — {category.label.ar}
                                {category.subcategories.length > 0 && (
                                  <ul>{category.subcategories.map((subcategory) => (
                                    <li key={subcategory.id}><code>{subcategory.id}</code> — {subcategory.label.ar}</li>
                                  ))}</ul>
                                )}
                              </li>
                            ))}
                          </ul>
                        </details>
                        {productImportNotice && <p className="admin-import-notice" role="status">{productImportNotice}</p>}
                      </section>

                      <form className="admin-new-product" onSubmit={addProduct}>
                        <div className="admin-new-product-heading"><span className="admin-new-icon"><Plus size={17} /></span><div><h3>إضافة موديل جديد</h3><p>ارفع صورة واضحة بصيغة JPG أو PNG أو WebP، بحد أقصى 3 ميجابايت.</p></div></div>
                        <div className="admin-new-product-fields">
                          <label>كود الموديل<input value={newModelCode} onChange={(event) => setNewModelCode(event.target.value)} placeholder="مثال: 248" /></label>
                          <label>الفئة<select value={newModelCategory} onChange={(event) => { if (isProductCategory(event.target.value, draft.categories)) { setNewModelCategory(event.target.value); setNewModelSubcategory('') } }}>{draft.categories.map((category) => <option key={category.id} value={category.id}>{category.label.ar}</option>)}</select></label>
                          <label>القسم<select value={newModelSubcategory} onChange={(event) => { const subcategory = event.target.value; if (isProductSubcategory(newModelCategory, subcategory, draft.categories)) { setNewModelSubcategory(subcategory) } else { setNewModelSubcategory('') } }}><option value="">بدون قسم فرعي</option>{draft.categories.find((category) => category.id === newModelCategory)?.subcategories.map((subcategory) => <option key={subcategory.id} value={subcategory.id}>{subcategory.label.ar}</option>)}</select></label>
                          <label className="admin-file-input"><ImagePlus size={16} />{newModelFile ? newModelFile.name : 'اختيار صورة'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setNewModelFile(event.currentTarget.files?.[0] ?? null)} /></label>
                          <button className="admin-add-product" type="submit" disabled={saving}><Plus size={16} /> إضافة</button>
                        </div>
                      </form>

                      <div className="admin-product-tools">
                        <label>بحث بكود الموديل<input value={productSearch} onChange={(event) => { setProductSearch(event.target.value); setVisibleProductCount(60) }} placeholder="اكتب الكود أو اللون…" /></label>
                        <span>عرض {Math.min(visibleProductCount, draft.products.filter((product) => !productSearch.trim() || (product.modelCode ?? '').includes(productSearch.trim())).length)} من {draft.products.filter((product) => !productSearch.trim() || (product.modelCode ?? '').includes(productSearch.trim())).length} موديل</span>
                        <div className="admin-bulk-select-actions">
                          <button className="admin-add-product" type="button" onClick={() => setSelectedProductIds(new Set(draft.products.filter((product) => !productSearch.trim() || (product.modelCode ?? '').includes(productSearch.trim())).slice(0, visibleProductCount).map((product) => product.id)))}>تحديد الكل</button>
                          <button className="admin-add-product" type="button" onClick={() => setSelectedProductIds(new Set())} disabled={selectedProductIds.size === 0}>إلغاء التحديد</button>
                          <button className="admin-delete-selected" type="button" onClick={removeSelectedProducts} disabled={selectedProductIds.size === 0}><Trash2 size={15} /> حذف المحدد ({selectedProductIds.size})</button>
                        </div>
                      </div>
                      <div className="admin-product-list">
                        {draft.products.filter((product) => !productSearch.trim() || (product.modelCode ?? '').includes(productSearch.trim())).slice(0, visibleProductCount).map((product, index) => (
                          <article className={`admin-product-row${selectedProductIds.has(product.id) ? ' is-selected' : ''}`} key={product.id}>
                            <label className="admin-product-select"><input type="checkbox" checked={selectedProductIds.has(product.id)} onChange={() => toggleProductSelection(product.id)} aria-label={`تحديد الموديل ${product.modelCode ?? index + 1}`} /></label>
                            <div className="admin-product-photo">
                              <img src={product.image} alt="" loading="lazy" decoding="async" />
                              <label className="admin-photo-replace" title="استبدال الصورة">
                                <ImagePlus size={14} />
                                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void handleProductImage(product.id, event)} />
                              </label>
                            </div>
                            <div className="admin-product-fields">
                              <label><span>كود الموديل</span><input value={product.modelCode ?? ''} onChange={(event) => updateProduct(product.id, { modelCode: event.target.value.trim() || null })} placeholder={`موديل ${index + 1}`} /></label>
                              <label><span>الفئة</span><select value={product.category} onChange={(event) => { if (isProductCategory(event.target.value, draft.categories)) updateProduct(product.id, { category: event.target.value, subcategory: null }) }}>{draft.categories.map((category) => <option key={category.id} value={category.id}>{category.label.ar}</option>)}</select></label>
                              <label><span>القسم</span><select value={product.subcategory ?? ''} onChange={(event) => { const subcategory = event.target.value; updateProduct(product.id, { subcategory: isProductSubcategory(product.category, subcategory, draft.categories) ? subcategory : null }) }}><option value="">بدون قسم فرعي</option>{draft.categories.find((category) => category.id === product.category)?.subcategories.map((subcategory) => <option key={subcategory.id} value={subcategory.id}>{subcategory.label.ar}</option>)}</select></label>
                            </div>
                            <span className="admin-upload-status" aria-live="polite">{uploadingProduct === product.id ? 'جارٍ رفع الصورة…' : ''}</span>
                            <button className="admin-delete-product" type="button" onClick={() => removeProduct(product.id)} aria-label={`حذف الموديل ${product.modelCode ?? index + 1}`}><Trash2 size={17} /></button>
                          </article>
                        ))}
                        {draft.products.length === 0 && <p className="admin-empty">لا توجد موديلات. أضف موديلًا جديدًا من النموذج أعلاه.</p>}
                      </div>
                      {draft.products.filter((product) => !productSearch.trim() || (product.modelCode ?? '').includes(productSearch.trim())).length > visibleProductCount && (
                        <button className="admin-add-product admin-load-more" type="button" onClick={() => setVisibleProductCount((count) => count + 60)}>عرض 60 موديلًا آخر</button>
                      )}
                    </div>
                  )}

                  {tab === 'reviews' && (
                    <div className="admin-section-content">
                      <div className="admin-section-intro">
                        <div><h2>تقييمات العملاء</h2><p>تظهر فيديوهات العملاء ضمن صفحة التقييمات على الموقع. أضف رابط فيديو عام من Facebook أو احذف فيديو موجودًا.</p></div>
                        <span className="admin-count">{draft.reviewVideos.length} / 50 فيديو</span>
                      </div>

                      <section className="admin-fields-card">
                        <h3>فيديوهات تقييمات العملاء</h3>
                      <form className="admin-new-product admin-new-review-video" onSubmit={addReviewVideo}>
                        <div className="admin-new-product-heading">
                          <span className="admin-new-icon"><Play size={17} /></span>
                          <div><h3>إضافة فيديو تقييم</h3><p>استخدم رابط فيديو أو Reel عام على Facebook، وليس رابط منشور خاص.</p></div>
                        </div>
                        <div className="admin-review-video-fields">
                          <label>رابط الفيديو على Facebook<input dir="ltr" type="url" value={newReviewVideoUrl} onChange={(event) => setNewReviewVideoUrl(event.target.value)} placeholder="https://www.facebook.com/..." required /></label>
                          <button className="admin-add-product" type="submit" disabled={saving || draft.reviewVideos.length >= 50}><Plus size={16} /> إضافة الفيديو</button>
                        </div>
                      </form>

                      <div className="admin-review-video-list">
                        {draft.reviewVideos.map((videoUrl, index) => (
                          <article className="admin-review-video-row" key={videoUrl}>
                            <span className="admin-new-icon"><Play size={16} /></span>
                            <a href={videoUrl} target="_blank" rel="noreferrer" dir="ltr">فيديو التقييم {index + 1} · Facebook</a>
                            <button className="admin-delete-product" type="button" onClick={() => removeReviewVideo(videoUrl)} aria-label={`حذف فيديو التقييم ${index + 1}`}><Trash2 size={17} /></button>
                          </article>
                        ))}
                        {draft.reviewVideos.length === 0 && <p className="admin-empty">لا توجد فيديوهات بعد. أضف رابط فيديو Facebook من النموذج أعلاه.</p>}
                      </div>
                      <p className="admin-save-note"><Check size={15} /> اضغط «حفظ التعديلات» ليظهر الفيديو للزوار. يجب أن يكون الفيديو عامًا ومسموحًا بتضمينه.</p>
                      </section>
                    </div>
                  )}

                  {tab === 'links' && (
                    <div className="admin-section-content">
                      <div className="admin-section-intro"><div><h2>بيانات المكتب وروابط التواصل</h2><p>حدّث رقم واتساب، الروابط الاجتماعية، الاسم والعناوين.</p></div></div>
                      {(['brand', 'links', 'address'] as const).map((group) => (
                        <section className="admin-fields-card" key={group}>
                          <h3>{group === 'brand' ? 'اسم العلامة' : group === 'links' ? 'روابط التواصل' : 'عنوان المكتب'}</h3>
                          <div className="admin-settings-grid">
                            {siteFields.filter((field) => field.group === group).map(({ key, label }) => (
                              key === 'brandLogoUrl' ? (
                                <div className="admin-brand-logo-field" key={key}>
                                  <label><span>{label}</span><input dir="ltr" value={draft.site[key]} onChange={(event) => updateSiteField(key, event.target.value)} /></label>
                                  <label className="admin-file-input"><ImagePlus size={15} />{uploadingProduct === 'brand-logo' ? 'جارٍ رفع الشعار…' : 'رفع شعار جديد'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void handleBrandLogoImage(event)} /></label>
                                </div>
                              ) : (
                                <label className={key.startsWith('address') ? 'admin-field-wide' : ''} key={key}>
                                  <span>{label}</span>
                                  {key.startsWith('address') ? (
                                    <textarea rows={2} value={draft.site[key]} onChange={(event) => updateSiteField(key, event.target.value)} />
                                  ) : (
                                    <input dir={key.endsWith('Url') || key === 'whatsappDisplayNumber' ? 'ltr' : undefined} value={draft.site[key]} onChange={(event) => updateSiteField(key, event.target.value)} />
                                  )}
                                </label>
                              )
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  )}

                  {tab === 'copy' && (
                    <div className="admin-section-content">
                      <div className="admin-section-intro"><div><h2>النصوص والترجمات</h2><p>ابحث عن أي نص في الموقع وعدّله للغة المختارة. استخدم المتغيرات مثل <code>{'{code}'}</code> كما هي.</p></div></div>
                      <div className="admin-copy-tools">
                        <label className="admin-language-select">لغة التحرير<select value={language} onChange={(event) => setLanguage(event.target.value as Language)}><option value="ar">العربية</option><option value="en">English</option><option value="fr">Français</option></select></label>
                        <label className="admin-copy-search"><span className="sr-only">ابحث في النصوص</span><input value={copySearch} onChange={(event) => setCopySearch(event.target.value)} placeholder="ابحث باسم النص أو بمحتواه…" /></label>
                      </div>
                      <p className="admin-copy-count">عرض {filteredTranslationKeys.length} من {Object.keys(draft.translations[language]).length} نص · {languageNames[language]}</p>
                      <div className="admin-translation-list">
                        {filteredTranslationKeys.map((key) => (
                          <label className="admin-translation-field" key={key}>
                            <span>{translationLabel(key)}</span>
                            <textarea
                              dir={language === 'ar' ? 'rtl' : 'ltr'}
                              rows={draft.translations[language][key].length > 120 ? 3 : 2}
                              value={draft.translations[language][key]}
                              onChange={(event) => setDraft((current) => ({
                                ...current,
                                translations: {
                                  ...current.translations,
                                  [language]: { ...current.translations[language], [key]: event.target.value },
                                },
                              }))}
                            />
                          </label>
                        ))}
                        {filteredTranslationKeys.length === 0 && <p className="admin-empty">لا توجد نصوص تطابق بحثك.</p>}
                      </div>
                    </div>
                  )}
                </main>
              </div>
            ) : (
              <main className="admin-login-wrap">
                <div className="admin-login-card">
                  <div className="admin-login-emblem"><ShieldCheck size={25} aria-hidden="true" /></div>
                  <p className="admin-kicker">مساحة خاصة بإدارة الموقع</p>
                  <h1 id="admin-title">مرحبًا بعودتك</h1>
                  <p className="admin-login-description">سجّل الدخول للوصول إلى إعدادات ومحتوى مكتب أولاد جمال.</p>
                  <form className="admin-login-form" onSubmit={login}>
                    <label>اسم الدخول<input autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} dir="ltr" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="اسم المستخدم" required /></label>
                    <label>كلمة المرور<span className="admin-password-field"><input autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} dir="ltr" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="أدخل كلمة المرور" required /><button type="button" onClick={() => setShowPassword((value) => !value)}>{showPassword ? 'إخفاء' : 'إظهار'}</button></span></label>
                    {error && <div className="admin-alert" role="alert">{error}</div>}
                    <button className="admin-login-submit" type="submit" disabled={checkingSession}>
                      {checkingSession ? 'جارٍ التحقق…' : 'دخول لوحة الإدارة'}
                      {!checkingSession && <ArrowUpRight size={16} aria-hidden="true" />}
                    </button>
                  </form>
                  <p className="admin-login-foot"><ShieldCheck size={13} /> اتصال مشفر · صلاحية الجلسة 8 ساعات</p>
                </div>
              </main>
            )}
          </section>
        </div>
      )}
    </>
  )
}
