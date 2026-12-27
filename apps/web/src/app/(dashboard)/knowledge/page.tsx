'use client';

import * as React from 'react';
import {
  BookOpen,
  Search,
  PlusCircle,
  FolderOpen,
  Trash2,
  Edit3,
  Layers,
  Sparkles,
  FileCheck2,
  UploadCloud,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  HelpCircle,
  ShoppingBag,
  Briefcase,
  ShieldAlert,
} from 'lucide-react';
import { useAgencyStore } from '@/lib/store';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/ui/Card';
import { Button } from '@/ui/Button';
import { Badge } from '@/ui/Badge';
import { Input } from '@/ui/Input';
import { Textarea } from '@/ui/Textarea';
import { Select } from '@/ui/Select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/ui/Dialog';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { Alert } from '@/ui/Alert';
import { KnowledgeCategory, KnowledgeEntry } from '@/types';
import { readSession } from '@/lib/session';
import { CardGridSkeleton } from '@/ui/Skeleton';

export default function KnowledgeBasePage() {
  const {
    knowledgeEntries,
    addKnowledgeEntry,
    updateKnowledgeEntry,
    deleteKnowledgeEntry,
    reindexKnowledgeEntry,
    businesses,
    selectedBusinessId,
    dataLoad,
  } = useAgencyStore();

  const [categoryFilter, setCategoryFilter] = React.useState<'ALL' | KnowledgeCategory>('ALL');
  const [searchTerm, setSearchTerm] = React.useState('');
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [editingEntry, setEditingEntry] = React.useState<KnowledgeEntry | null>(null);
  const [formActionError, setFormActionError] = React.useState('');
  const [actionError, setActionError] = React.useState('');
  const [isSaving, setIsSaving] = React.useState(false);
  const [pendingEntryId, setPendingEntryId] = React.useState<string | null>(null);
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  const [canManageKnowledge, setCanManageKnowledge] = React.useState(demoMode);

  React.useEffect(() => {
    const role = readSession()?.user.role;
    setCanManageKnowledge(demoMode || role === 'SUPERADMIN' || role === 'AGENCY_ADMIN' || role === 'BUSINESS_OWNER');
  }, [demoMode]);

  // Form State
  const [targetBusinessId, setTargetBusinessId] = React.useState(businesses[0]?.id || '');
  const [category, setCategory] = React.useState<KnowledgeCategory>('FAQ');
  const [title, setTitle] = React.useState('');
  const [content, setContent] = React.useState('');

  React.useEffect(() => {
    if (selectedBusinessId !== 'ALL' && businesses.some((business) => business.id === selectedBusinessId)) {
      setTargetBusinessId(selectedBusinessId);
    } else if (!businesses.some((business) => business.id === targetBusinessId)) {
      setTargetBusinessId(businesses[0]?.id || '');
    }
  }, [businesses, selectedBusinessId, targetBusinessId]);

  const businessOptions = selectedBusinessId === 'ALL'
    ? businesses
    : businesses.filter((business) => business.id === selectedBusinessId);

  const filteredEntries = knowledgeEntries.filter((entry) => {
    if (selectedBusinessId !== 'ALL' && entry.businessId !== selectedBusinessId) {
      return false;
    }
    if (categoryFilter !== 'ALL' && entry.category !== categoryFilter) {
      return false;
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      return entry.title.toLowerCase().includes(q) || entry.content.toLowerCase().includes(q);
    }
    return true;
  });

  const handleOpenAdd = () => {
    setEditingEntry(null);
    setFormActionError('');
    setCategory('FAQ');
    setTitle('');
    setContent('');
    if (selectedBusinessId !== 'ALL') setTargetBusinessId(selectedBusinessId);
    else if (!targetBusinessId && businesses[0]) setTargetBusinessId(businesses[0].id);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (entry: KnowledgeEntry) => {
    setEditingEntry(entry);
    setFormActionError('');
    setTargetBusinessId(entry.businessId);
    setCategory(entry.category);
    setTitle(entry.title);
    setContent(entry.content);
    setIsModalOpen(true);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !content.trim() || isSaving) return;
    const businessId = selectedBusinessId !== 'ALL' ? selectedBusinessId : targetBusinessId;
    if (!editingEntry && !businessId) {
      setFormActionError('Select a business before creating an entry.');
      return;
    }

    setFormActionError('');
    setIsSaving(true);
    try {
      if (editingEntry) {
        await updateKnowledgeEntry(editingEntry.id, {
          category,
          title: title.trim(),
          content: content.trim(),
        });
      } else {
        await addKnowledgeEntry({
          businessId,
          category,
          title: title.trim(),
          content: content.trim(),
        });
      }
      setIsModalOpen(false);
    } catch (error) {
      setFormActionError(error instanceof Error ? error.message : 'Could not save this knowledge entry.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (entry: KnowledgeEntry) => {
    setActionError('');
    setPendingEntryId(entry.id);
    try {
      await deleteKnowledgeEntry(entry.id);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not delete this knowledge entry.');
    } finally {
      setPendingEntryId(null);
    }
  };

  const handleReindex = async (entry: KnowledgeEntry) => {
    setActionError('');
    setPendingEntryId(entry.id);
    try {
      await reindexKnowledgeEntry(entry.id);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not re-index this knowledge entry.');
    } finally {
      setPendingEntryId(null);
    }
  };

  // Bulk import sample templates helper
  const handleBulkImportSample = () => {
    const bizId = selectedBusinessId !== 'ALL' ? selectedBusinessId : businesses[0]?.id || 'biz-1';
    const samples: KnowledgeEntry[] = [
      {
        id: `k-sample-1-${Date.now()}`,
        businessId: bizId,
        category: 'FAQ',
        title: 'Accepted Payment Methods and Insurance Providers',
        content:
          'We accept Visa, MasterCard, American Express, Apple Pay, HSA/FSA health savings accounts, and direct bank wire transfers. We are also in-network with Delta Dental, Cigna, MetLife, and Aetna.',
        chunksCount: 2,
        embeddingStatus: 'EMBEDDED',
        updatedAt: new Date().toISOString(),
      },
      {
        id: `k-sample-2-${Date.now()}`,
        businessId: bizId,
        category: 'POLICIES',
        title: 'Privacy and HIPAA Confidentiality Standards',
        content:
          'All patient chat transcripts, medical notes, and uploaded photos are encrypted at rest using AES-256 and transmitted under strict HIPAA compliance rules. Data is never shared with third-party advertisers.',
        chunksCount: 2,
        embeddingStatus: 'EMBEDDED',
        updatedAt: new Date().toISOString(),
      },
      {
        id: `k-sample-3-${Date.now()}`,
        businessId: bizId,
        category: 'SERVICES',
        title: 'Complimentary Initial Smile Assessment',
        content:
          'First-time patients receive a free 20-minute digital aesthetic preview using our 3D scanner. Includes before-and-after smile simulation and personalized treatment roadmap.',
        chunksCount: 2,
        embeddingStatus: 'EMBEDDED',
        updatedAt: new Date().toISOString(),
      },
    ];

    samples.forEach((sample) => addKnowledgeEntry(sample));
  };

  const categoryIcons = {
    FAQ: <HelpCircle className="w-3.5 h-3.5 text-sky-400" />,
    SERVICES: <Briefcase className="w-3.5 h-3.5 text-emerald-400" />,
    PRODUCTS: <ShoppingBag className="w-3.5 h-3.5 text-teal-400" />,
    POLICIES: <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />,
  };

  return (
    <ErrorBoundary fallbackTitle="Knowledge Base Error" fallbackMessage="Failed to render knowledge base catalog. Click retry to reload.">
      <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center gap-2">
            <BookOpen className="w-7 h-7 text-emerald-400" />
            Knowledge Base & Embeddings
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Semantic documents, FAQs, and business policies vectorized into the agent&#39;s RAG brain.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {demoMode && (
            <Button onClick={handleBulkImportSample} variant="outline" size="sm" className="text-xs">
              <UploadCloud className="mr-1.5 h-4 w-4" /> Load Demo Sample Pack
            </Button>
          )}

          {canManageKnowledge && (
            <Button
              onClick={handleOpenAdd}
              variant="primary"
              size="sm"
              className="shadow-lg shadow-emerald-950/50"
            >
              <PlusCircle className="w-4 h-4 mr-1.5" />
              Add Knowledge Entry
            </Button>
          )}
        </div>
      </div>

      {actionError && <Alert variant="destructive" title="Knowledge action failed">{actionError}</Alert>}
      {dataLoad.knowledge.status === 'error' && <Alert variant="destructive" title="Knowledge unavailable">{dataLoad.knowledge.error}</Alert>}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Input
            icon={<Search className="w-4 h-4" />}
            placeholder="Search FAQs, service terms, or policies..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        {/* Categories */}
        <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
          <Button
            variant={categoryFilter === 'ALL' ? 'emerald' : 'secondary'}
            size="sm"
            onClick={() => setCategoryFilter('ALL')}
          >
            All Categories ({knowledgeEntries.length})
          </Button>
          <Button
            variant={categoryFilter === 'FAQ' ? 'emerald' : 'secondary'}
            size="sm"
            onClick={() => setCategoryFilter('FAQ')}
          >
            FAQs
          </Button>
          <Button
            variant={categoryFilter === 'SERVICES' ? 'emerald' : 'secondary'}
            size="sm"
            onClick={() => setCategoryFilter('SERVICES')}
          >
            Services
          </Button>
          <Button
            variant={categoryFilter === 'PRODUCTS' ? 'emerald' : 'secondary'}
            size="sm"
            onClick={() => setCategoryFilter('PRODUCTS')}
          >
            Products
          </Button>
          <Button
            variant={categoryFilter === 'POLICIES' ? 'emerald' : 'secondary'}
            size="sm"
            onClick={() => setCategoryFilter('POLICIES')}
          >
            Policies
          </Button>
        </div>
      </div>

      {/* Knowledge Cards Grid */}
      <div aria-busy={dataLoad.knowledge.status === 'idle' || dataLoad.knowledge.status === 'loading'} aria-label={dataLoad.knowledge.status === 'idle' || dataLoad.knowledge.status === 'loading' ? 'Loading knowledge entries' : undefined} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {(dataLoad.knowledge.status === 'idle' || dataLoad.knowledge.status === 'loading') && knowledgeEntries.length === 0 ? (
          <div className="col-span-full"><CardGridSkeleton count={6} className="lg:grid-cols-3" /></div>
        ) : filteredEntries.length === 0 ? (
          <p className="col-span-full py-10 text-center text-sm text-slate-400">
            {dataLoad.knowledge.status === 'error' ? 'Knowledge entries could not be loaded.' : 'No knowledge entries match this selection.'}
          </p>
        ) : filteredEntries.map((entry) => {
          const biz = businesses.find((b) => b.id === entry.businessId);

          return (
            <Card
              key={entry.id}
              className="border-slate-800 bg-slate-900/60 hover:border-slate-700 transition-all flex flex-col justify-between"
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <Badge variant="secondary" size="sm" className="gap-1 font-semibold">
                    {categoryIcons[entry.category]}
                    {entry.category}
                  </Badge>

                  <Badge
                    variant={entry.embeddingStatus === 'FAILED' ? 'destructive' : entry.embeddingStatus === 'EMBEDDED' ? 'emerald' : 'warning'}
                    size="sm"
                  >
                    {entry.embeddingStatus === 'FAILED' ? <AlertCircle className="mr-1 h-3 w-3" /> : entry.embeddingStatus === 'EMBEDDED' ? <CheckCircle2 className="mr-1 h-3 w-3" /> : <Clock className="mr-1 h-3 w-3" />}
                    {entry.embeddingStatus === 'EMBEDDED' ? 'Indexed' : entry.embeddingStatus === 'INDEXING' ? 'Indexing' : entry.embeddingStatus === 'FAILED' ? 'Index failed' : 'Pending'}
                  </Badge>
                </div>

                <CardTitle className="text-base text-white mt-2 line-clamp-1">
                  {entry.title}
                </CardTitle>
                <CardDescription className="text-xs text-emerald-400">
                  {biz?.name || 'General Business'}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3 text-xs">
                <p className="text-slate-300 leading-relaxed line-clamp-4">
                  {entry.content}
                </p>

                {/* Chunk count returned by the API */}
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-sky-400" />
                    <strong>{entry.chunksCount}</strong> indexed chunks
                  </span>
                  <span>
                    {new Date(entry.updatedAt).toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </div>

                {/* Entry actions */}
                {canManageKnowledge && (
                  <div className="flex flex-wrap items-center justify-end gap-1 pt-2 border-t border-slate-800/80">
                    <Button onClick={() => handleOpenEdit(entry)} variant="ghost" size="sm" className="h-7 text-xs text-slate-400 hover:text-white">
                      <Edit3 className="mr-1 h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button onClick={() => void handleReindex(entry)} variant="ghost" size="sm" disabled={pendingEntryId === entry.id} className="h-7 text-xs text-slate-400 hover:text-white">
                      <Layers className="mr-1 h-3.5 w-3.5" /> Re-index
                    </Button>
                    <Button onClick={() => void handleDelete(entry)} variant="ghost" size="sm" disabled={pendingEntryId === entry.id} className="h-7 text-xs text-rose-400 hover:bg-rose-950/30 hover:text-rose-300">
                      <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Add / Edit Knowledge Entry Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent onClose={() => setIsModalOpen(false)}>
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>
                {editingEntry ? 'Edit Knowledge Entry' : 'Add Knowledge Document'}
              </DialogTitle>
              <DialogDescription>
                The API saves this entry and indexes its content with the configured NVIDIA Nemotron embedding model.
              </DialogDescription>
            </DialogHeader>
            {formActionError && <Alert variant="destructive" title="Could not save knowledge entry">{formActionError}</Alert>}

            <div className="space-y-4 py-2 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Assign Business Tenant
                  </label>
                  <Select
                    value={targetBusinessId}
                    disabled={Boolean(editingEntry)}
                    onChange={(e) => setTargetBusinessId(e.target.value)}
                  >
                    {businessOptions.map((business) => (
                      <option key={business.id} value={business.id}>
                        {business.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Category
                  </label>
                  <Select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
                  >
                    <option value="FAQ">FAQ</option>
                    <option value="SERVICES">Services</option>
                    <option value="PRODUCTS">Products</option>
                    <option value="POLICIES">Policies</option>
                  </Select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Title / Subject *
                </label>
                <Input
                  required
                  placeholder="e.g. Tooth Extraction Aftercare & Pain Management"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Document Knowledge Content *
                </label>
                <Textarea
                  required
                  rows={6}
                  placeholder="Type or paste complete knowledge text, pricing tables, conditions, or instructions..."
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                />
                <div className="mt-1 text-right text-[11px] text-slate-400">
                  {content.length} characters
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={isSaving || (!editingEntry && !targetBusinessId)}>
                {isSaving ? 'Saving and indexing…' : editingEntry ? 'Save changes' : 'Save and index'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
    </ErrorBoundary>
  );
}
