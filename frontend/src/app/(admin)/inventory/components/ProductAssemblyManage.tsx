"use client";
// Assemble Manage / Disassemble Manage: one row per entry, edit / delete / approve while pending,
// reverse an approved one (with remarks)
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ColumnDef } from "@tanstack/react-table";
import { toast } from "react-toastify";
import Swal from "sweetalert2";
import { FiCheckCircle, FiEdit, FiEye, FiRotateCcw, FiTrash } from "react-icons/fi";
import { useAuth } from "@/context/AuthContext";
import { useAlert } from "@/hooks/useAlert";
import { useDebounce } from "@/hooks/useDebounce";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import ComponentCard from "@/components/common/ComponentCard";
import { DataTable } from "@/components/tables/DataTable";
import ActionButtons from "@/components/ui/button/ActionButton";
import { formatDate, formatMoney } from "@/lib/format";
import { apiErrorMessage } from "@/lib/options";
import { ASSEMBLY_STATUS, ASSEMBLY_TYPE, AssemblyRow, productAssemblyService } from "@/services/productAssemblyService";
import { ProductAssemblyViewModal, statusText } from "./ProductAssemblyView";

const STATUS_OPTIONS = [
  { value: String(ASSEMBLY_STATUS.PENDING), label: "Pending" },
  { value: String(ASSEMBLY_STATUS.APPROVED), label: "Approved" },
  { value: String(ASSEMBLY_STATUS.REVERSED), label: "Reversed" },
];

const ALL_PERMISSIONS = [
  "product-assembly.view",
  "product-assembly.create",
  "product-assembly.edit",
  "product-assembly.delete",
  "product-assembly.approve",
  "product-assembly.reverse",
];

function dateTime(value?: string | null) {
  if (!value) {
    return "";
  }
  return `${formatDate(value)} ${String(value).slice(11, 16)}`;
}

function StatusBadge({ status }: { status: number }) {
  let color = "bg-warning-50 text-warning-600 dark:bg-warning-500/15 dark:text-orange-400";
  if (status === ASSEMBLY_STATUS.APPROVED) {
    color = "bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500";
  }
  if (status === ASSEMBLY_STATUS.REVERSED) {
    color = "bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300";
  }
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${color}`}>{statusText(status)}</span>;
}

export default function ProductAssemblyManage({ type }: { type: number }) {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const { confirm } = useAlert();

  const isAssemble = type === ASSEMBLY_TYPE.ASSEMBLE;
  const pageTitle = isAssemble ? "Assemble Manage" : "Disassemble Manage";
  const entryPath = isAssemble ? "/inventory/assemble" : "/inventory/disassemble";

  const [rows, setRows] = useState<AssemblyRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<Record<string, string | number>>({});
  const debouncedFilters = useDebounce(filters, 300);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 });
  const [viewId, setViewId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await productAssemblyService.getRows({
        ...debouncedFilters,
        type: type,
        page: pagination.pageIndex + 1,
        per_page: pagination.pageSize,
      });
      setRows(res.data);
      setTotal(res.total);
    } catch {
      toast.error("Failed to load entries");
    } finally {
      setLoading(false);
    }
  }, [debouncedFilters, pagination.pageIndex, pagination.pageSize, type]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    document.title = `${pageTitle} | Multibrand POS`;
  }, [pageTitle]);

  const handleFilterChange = useCallback((name: string, value: string | number) => {
    setFilters((prev) => ({ ...prev, [name]: value }));
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, []);

  const removeEntry = useCallback(async (entry: AssemblyRow) => {
    const result = await confirm({ title: "Delete Entry?", text: `Delete ${entry.entry_no}? This can not be undone.` });
    if (!result.isConfirmed) {
      return;
    }
    try {
      await productAssemblyService.remove(entry.id);
      toast.success(`${entry.entry_no} deleted`);
      load();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Something went wrong"));
    }
  }, [confirm, load]);

  const approveEntry = useCallback(async (entry: AssemblyRow) => {
    let text = `Approve ${entry.entry_no}? The parts go out of stock and the product comes in under a new barcode.`;
    if (!isAssemble) {
      text = `Approve ${entry.entry_no}? The product goes out of stock and every part comes in under a new barcode.`;
    }
    const result = await confirm({ title: "Approve Entry?", text: text });
    if (!result.isConfirmed) {
      return;
    }
    try {
      await productAssemblyService.approve(entry.id);
      toast.success("Approved Successfully");
      load();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Something went wrong"));
    }
  }, [confirm, load, isAssemble]);

  // reverse needs a reason, like erp disassemblyBack
  const reverseEntry = useCallback(async (entry: AssemblyRow) => {
    const result = await Swal.fire({
      theme: "auto",
      title: "Reverse Entry?",
      text: `${entry.entry_no}: every stock of this entry goes back. Only possible while its new stock is not used.`,
      icon: "warning",
      input: "text",
      inputPlaceholder: "Remarks",
      inputAttributes: { maxlength: "255" },
      showCancelButton: true,
      reverseButtons: true,
      confirmButtonText: "Reverse",
      scrollbarPadding: false,
      inputValidator: (value) => {
        if (!value || !value.trim()) {
          return "Please Enter Remarks";
        }
        return null;
      },
    });
    if (!result.isConfirmed) {
      return;
    }
    try {
      await productAssemblyService.reverse(entry.id, String(result.value).trim());
      toast.success("Reversed Successfully");
      load();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Something went wrong"));
    }
  }, [load]);

  const columns = useMemo((): ColumnDef<AssemblyRow>[] => [
    {
      id: "entry_date",
      accessorKey: "entry_date",
      header: "Date",
      meta: { filterVariant: "text", widthClass: "w-[110px]" },
      cell: ({ row }) => formatDate(row.original.entry_date),
    },
    {
      id: "entry_no",
      accessorKey: "entry_no",
      header: "Entry No",
      meta: { filterVariant: "text", widthClass: "w-[120px]" },
      cell: ({ row }) => (
        <div>
          <div className="whitespace-nowrap font-semibold text-gray-800 dark:text-white/90">{row.original.entry_no}</div>
          <div className="text-xs text-gray-400">{row.original.items} part(s)</div>
        </div>
      ),
    },
    {
      id: "product_name",
      accessorKey: "product_name",
      header: "Product",
      meta: { filterVariant: "text", widthClass: "min-w-[180px]" },
      cell: ({ row }) => (
        <div>
          <div>{row.original.product_name}</div>
          <div className="text-xs text-gray-400">{row.original.part_number}</div>
        </div>
      ),
    },
    {
      id: "barcode",
      accessorKey: "barcode",
      header: "Barcode",
      meta: { filterVariant: "text", widthClass: "w-[130px]" },
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.barcode}</span>,
    },
    {
      id: "qty",
      header: "Qty",
      meta: { filterVariant: "none", widthClass: "w-[60px]" },
      cell: ({ row }) => Number(row.original.qty),
    },
    {
      id: "total_price",
      header: "Amount",
      meta: { filterVariant: "none", widthClass: "w-[100px]" },
      cell: ({ row }) => formatMoney(row.original.total_price),
    },
    {
      id: "created_by_name",
      header: "Created",
      meta: { filterVariant: "none", widthClass: "min-w-[130px]" },
      cell: ({ row }) => (
        <div>
          <div>{row.original.created_by_name}</div>
          <div className="text-xs text-gray-400">{dateTime(row.original.created_at)}</div>
        </div>
      ),
    },
    {
      id: "approved_by_name",
      header: "Approved",
      meta: { filterVariant: "none", widthClass: "min-w-[130px]" },
      cell: ({ row }) => (
        <div>
          <div>{row.original.approved_by_name}</div>
          <div className="text-xs text-gray-400">{dateTime(row.original.approved_at)}</div>
        </div>
      ),
    },
    {
      id: "status",
      accessorKey: "status",
      header: "Status",
      meta: { filterVariant: "select", filterOptions: STATUS_OPTIONS, widthClass: "w-[90px]" },
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      id: "actions",
      header: "Options",
      meta: { filterVariant: "none", widthClass: "w-[150px]" },
      cell: ({ row }) => {
        const entry = row.original;
        const pending = entry.status === ASSEMBLY_STATUS.PENDING;
        const approved = entry.status === ASSEMBLY_STATUS.APPROVED;
        return (
          <ActionButtons
            row={entry}
            buttons={[
              { icon: FiEye, variant: "success", size: "sm", tooltip: "View Details", onClick: () => setViewId(entry.id) },
              {
                icon: FiEdit, variant: "primary", size: "sm", tooltip: "Edit",
                show: () => pending && hasPermission("product-assembly.edit"),
                onClick: () => router.push(`${entryPath}?id=${entry.id}`),
              },
              {
                icon: FiTrash, variant: "danger", size: "sm", tooltip: "Delete",
                show: () => pending && hasPermission("product-assembly.delete"),
                onClick: () => removeEntry(entry),
              },
              {
                icon: FiCheckCircle, variant: "success", size: "sm", tooltip: "Approve",
                show: () => pending && hasPermission("product-assembly.approve"),
                onClick: () => approveEntry(entry),
              },
              {
                icon: FiRotateCcw, variant: "warning", size: "sm", tooltip: "Reverse",
                show: () => approved && hasPermission("product-assembly.reverse"),
                onClick: () => reverseEntry(entry),
              },
            ]}
          />
        );
      },
    },
  ], [hasPermission, removeEntry, approveEntry, reverseEntry, router, entryPath]);

  let desc = "Approve to take the parts out of stock and put the made product in. An approved entry can be reversed while its new stock is not used.";
  if (!isAssemble) {
    desc = "Approve to take the product out of stock and put its parts in. An approved entry can be reversed while its new stock is not used.";
  }

  return (
    <AccessRoute requiredPermissions={ALL_PERMISSIONS}>
      <div>
        <PageBreadcrumb items={[{ title: "Inventory" }, { title: pageTitle }]} />
        <ComponentCard
          title={pageTitle}
          desc={desc}
          showAddButton={hasPermission("product-assembly.create")}
          buttonLabel={isAssemble ? "New Assemble" : "New Disassemble"}
          openModal={() => router.push(entryPath)}
        >
          <DataTable
            columns={columns}
            data={rows}
            pagination={pagination}
            onPaginationChange={setPagination}
            onColumnFilterChange={handleFilterChange}
            total={total}
            loading={loading}
            exportFilename={isAssemble ? "assembles" : "disassembles"}
          />
        </ComponentCard>
        <ProductAssemblyViewModal entryId={viewId} onClose={() => setViewId(null)} />
      </div>
    </AccessRoute>
  );
}
