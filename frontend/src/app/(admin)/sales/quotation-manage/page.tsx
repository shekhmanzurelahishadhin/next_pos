"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ColumnDef } from "@tanstack/react-table";
import { toast } from "react-toastify";
import { FiEdit, FiEye, FiTrash } from "react-icons/fi";
import { useAuth } from "@/context/AuthContext";
import { useAlert } from "@/hooks/useAlert";
import { useDebounce } from "@/hooks/useDebounce";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import ComponentCard from "@/components/common/ComponentCard";
import { DataTable } from "@/components/tables/DataTable";
import ActionButtons from "@/components/ui/button/ActionButton";
import Button from "@/components/ui/button/Button";
import { formatDate, formatMoney } from "@/lib/format";
import { apiErrorMessage, loadOptions, Option } from "@/lib/options";
import { QuotationRow, saleQuotationService } from "@/services/saleQuotationService";
import { QuotationPrint } from "../components/QuotationPrint";

// parts_bazar "Manage Sales Quotation": one row per product line, quotation columns merged
export default function QuotationManage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const { confirm } = useAlert();

  const [rows, setRows] = useState<QuotationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [stores, setStores] = useState<Option[]>([]);
  const [filters, setFilters] = useState<Record<string, string | number>>({});
  const debouncedFilters = useDebounce(filters, 300);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 });
  const [printId, setPrintId] = useState<number | null>(null);
  const [previewNo, setPreviewNo] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await saleQuotationService.getQuotations({ ...debouncedFilters, page: pagination.pageIndex + 1, per_page: pagination.pageSize });
      setRows(res.data);
      setTotal(res.total);
    } catch {
      toast.error("Failed to load quotations");
    } finally {
      setLoading(false);
    }
  }, [debouncedFilters, pagination.pageIndex, pagination.pageSize]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    document.title = "Sales Quotation Manage | Multibrand POS";
    // the store list is only for the filter, the page still works without it
    loadOptions("/configure/stores")
      .then(setStores)
      .catch(() => {});
  }, []);

  const handleFilterChange = useCallback((name: string, value: string | number) => {
    setFilters((prev) => ({ ...prev, [name]: value }));
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, []);

  // "Print SQ Preview" box of parts_bazar: open the print view of the typed SQ No
  async function printPreview() {
    const quotationNo = previewNo.trim();
    if (!quotationNo) {
      toast.error("Please enter SQ No!");
      return;
    }
    try {
      const res = await saleQuotationService.getQuotations({ quotation_no: quotationNo, per_page: 50 });
      let foundId: number | null = null;
      for (const row of res.data) {
        if (row.quotation_no.toLowerCase() === quotationNo.toLowerCase()) {
          foundId = row.sale_quotation_id;
        }
      }
      if (!foundId) {
        toast.error("Quotation not found");
        return;
      }
      setPrintId(foundId);
    } catch {
      toast.error("Failed to load quotation");
    }
  }

  const deleteQuotation = useCallback(async (row: QuotationRow) => {
    const result = await confirm({ title: "Delete Quotation?", text: `Are you sure you want to delete ${row.quotation_no}?` });
    if (!result.isConfirmed) {
      return;
    }
    try {
      await saleQuotationService.deleteQuotation(row.sale_quotation_id);
      toast.success("Deleted Successfully!");
      load();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Something went wrong"));
    }
  }, [confirm, load]);

  const columns = useMemo((): ColumnDef<QuotationRow>[] => {
    // the quotation columns are merged over its product rows
    function byQuotation(row: QuotationRow) {
      return row.sale_quotation_id;
    }

    function money(value: string | number) {
      return <span className="block text-right">{formatMoney(value)}</span>;
    }

    return [
      {
        id: "quotation_no",
        accessorKey: "quotation_no",
        header: "SQ No",
        meta: { filterVariant: "text", mergeBy: byQuotation, widthClass: "w-[110px]" },
        cell: ({ row }) => (
          <div>
            <div className="font-semibold text-gray-800 dark:text-white/90">{row.original.quotation_no}</div>
            <div className="text-xs text-gray-400">{formatDate(row.original.quotation_date)}</div>
          </div>
        ),
      },
      {
        id: "memo_no",
        accessorKey: "memo_no",
        header: "Memo No",
        meta: { filterVariant: "text", mergeBy: byQuotation, widthClass: "w-[90px]" },
        cell: ({ row }) => row.original.memo_no || "",
      },
      {
        id: "customer_name",
        accessorKey: "customer_name",
        header: "Customer",
        meta: { filterVariant: "text", mergeBy: byQuotation, widthClass: "min-w-[150px]" },
        cell: ({ row }) => (
          <div>
            <div className="text-gray-800 dark:text-white/90">{row.original.customer_name}</div>
            {row.original.customer_phone && <div className="text-xs text-gray-400">{row.original.customer_phone}</div>}
            {row.original.company_name && <div className="text-xs text-gray-400">{row.original.company_name}</div>}
          </div>
        ),
      },
      {
        id: "store_id",
        accessorKey: "store_name",
        header: "Store",
        meta: { filterVariant: "searchSelect", filterOptions: stores, mergeBy: byQuotation, widthClass: "min-w-[130px]" },
        cell: ({ row }) => row.original.store_name,
      },
      {
        id: "car_no",
        accessorKey: "car_no",
        header: "Car No",
        meta: { filterVariant: "text", mergeBy: byQuotation, widthClass: "w-[90px]" },
        cell: ({ row }) => row.original.car_no || "",
      },
      {
        id: "location_name",
        accessorKey: "location_name",
        header: "Location",
        meta: { filterVariant: "text", widthClass: "w-[100px]" },
        cell: ({ row }) => row.original.location_name,
      },
      {
        id: "product_name",
        accessorKey: "product_name",
        header: "Product Name",
        meta: { filterVariant: "text", widthClass: "w-[150px]" },
        cell: ({ row }) => row.original.product_name,
      },
      {
        id: "part_number",
        accessorKey: "part_number",
        header: "Part Number",
        meta: { filterVariant: "text", widthClass: "w-[110px]" },
        cell: ({ row }) => <span className="font-medium text-gray-800 dark:text-white/90">{row.original.part_number}</span>,
      },
      {
        id: "sell_price",
        header: "Sell Price",
        meta: { filterVariant: "none", widthClass: "w-[90px]" },
        cell: ({ row }) => money(row.original.sell_price),
      },
      {
        id: "discount",
        header: "Discount",
        meta: { filterVariant: "none", widthClass: "w-[80px]" },
        cell: ({ row }) => money(row.original.discount),
      },
      {
        id: "qty",
        header: "Qty",
        meta: { filterVariant: "none", widthClass: "w-[50px]" },
        cell: ({ row }) => <span className="block text-right">{Number(row.original.qty)}</span>,
      },
      {
        id: "total_amount",
        header: "Line Total",
        meta: { filterVariant: "none", widthClass: "w-[90px]" },
        cell: ({ row }) => money(row.original.total_amount),
      },
      {
        id: "grand_total_with_vat",
        header: "Net Total",
        meta: { filterVariant: "none", mergeBy: byQuotation, widthClass: "w-[100px]" },
        cell: ({ row }) => <span className="block text-right font-semibold text-gray-800 dark:text-white/90">{formatMoney(row.original.grand_total_with_vat)}</span>,
      },
      {
        id: "actions",
        header: "Actions",
        meta: { filterVariant: "none", mergeBy: byQuotation, widthClass: "w-[110px]" },
        cell: ({ row }) => {
          const quotation = row.original;
          return (
            <ActionButtons
              row={quotation}
              buttons={[
                { icon: FiEye, variant: "success", size: "sm", tooltip: "View / Print", onClick: () => setPrintId(quotation.sale_quotation_id) },
                {
                  icon: FiEdit, variant: "primary", size: "sm", tooltip: "Edit",
                  show: () => hasPermission("sale-quotation.edit"),
                  onClick: () => router.push(`/sales/quotation?id=${quotation.sale_quotation_id}`),
                },
                {
                  icon: FiTrash, variant: "danger", size: "sm", tooltip: "Delete",
                  show: () => hasPermission("sale-quotation.delete"),
                  onClick: () => deleteQuotation(quotation),
                },
              ]}
            />
          );
        },
      },
    ];
  }, [stores, hasPermission, router, deleteQuotation]);

  return (
    <AccessRoute requiredPermissions={["sale-quotation.view", "sale-quotation.create", "sale-quotation.edit", "sale-quotation.delete"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Sales" }, { title: "Sales Quotation Manage" }]} />

        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]">
          <span className="text-sm font-semibold text-gray-800 dark:text-white/90">Print SQ Preview</span>
          <input
            type="text"
            value={previewNo}
            placeholder="SQ No"
            onChange={(e) => setPreviewNo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                printPreview();
              }
            }}
            className="h-9 w-48 rounded-md border border-gray-300 bg-transparent px-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
          />
          <Button type="button" size="sm" onClick={printPreview}>Preview</Button>
        </div>

        <ComponentCard
          title="Manage Sales Quotation"
          desc="A quotation does not move stock or accounts."
          showAddButton={hasPermission("sale-quotation.create")}
          buttonLabel="New Quotation"
          openModal={() => router.push("/sales/quotation")}
        >
          <DataTable
            columns={columns}
            data={rows}
            pagination={pagination}
            onPaginationChange={setPagination}
            onColumnFilterChange={handleFilterChange}
            total={total}
            loading={loading}
            exportFilename="sales-quotations"
            showExportAllOption={false}
          />
        </ComponentCard>
        <QuotationPrint quotationId={printId} onClose={() => setPrintId(null)} />
      </div>
    </AccessRoute>
  );
}
