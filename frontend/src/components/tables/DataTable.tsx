"use client";

import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  useReactTable,
  SortingState,
  ColumnFiltersState,
  getFilteredRowModel,
  RowData,
} from "@tanstack/react-table";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { DataTablePagination } from "./DataTablePagination";
import { DataTableToolbar } from "./DataTableToolbar";
import SkeletonLoader from "../ui/skeleton/SkeletonLoader";
import { Filter } from "./Filter";

// extra settings a column can have; the only place this is declared for the whole app
declare module "@tanstack/react-table" {
  // TValue must stay so this matches the library's own ColumnMeta
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    filterVariant?: "text" | "select" | "searchSelect" | "none";
    // Rows next to each other with the same key share one merged cell
    mergeBy?: (row: TData) => string | number | null | undefined;
    widthClass?: string;
    minWidth?: string;
    maxWidth?: string;
    placeholder?: string;
    filterOptions?: { value: string; label: string }[];
    align?: "left" | "right"; // "right" for money and quantity columns
    exportable?: boolean;
    exportHeader?: string;
    exportValue?: (row: TData, index?: number) => string | number;
  }
}

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  searchKey?: string;
  pagination?: {
    pageIndex: number;
    pageSize: number;
  };
  onPaginationChange?: (pagination: { pageIndex: number; pageSize: number }) => void;
  total?: number;
  loading?: boolean;
  onSearchChange?: (value: string) => void;
  onColumnFilterChange?: (columnId: string, value: string) => void;
  exportFilename?: string;
  exportAllData?: () => Promise<TData[]>;
  showExportAllOption?: boolean;
}

export function DataTable<TData, TValue>({
  columns,
  data,
  searchKey,
  pagination,
  onPaginationChange,
  total,
  loading = false,
  onColumnFilterChange,
  exportFilename = "data",
  exportAllData,
  showExportAllOption = false,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [rowSelection, setRowSelection] = useState({});

  // Filter values wait here and are applied together when the user clicks outside the table
  const tableBoxRef = useRef<HTMLDivElement>(null);
  const pendingFilters = useRef<Record<string, string>>({});
  const appliedFilters = useRef<Record<string, string>>({});

  const stageFilter = useCallback((columnId: string, value: string) => {
    pendingFilters.current[columnId] = value;
  }, []);

  const applyFilters = useCallback(() => {
    const pending = pendingFilters.current;
    pendingFilters.current = {};
    Object.entries(pending).forEach(([columnId, value]) => {
      if ((appliedFilters.current[columnId] ?? "") === value) return;
      appliedFilters.current[columnId] = value;
      onColumnFilterChange?.(columnId, value);
    });
  }, [onColumnFilterChange]);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // the dropdown list of a filter opens outside the table, so a click on it does not count
      if (tableBoxRef.current?.contains(target) || target.closest(".dt-filter__menu")) return;
      applyFilters();
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [applyFilters]);

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onSortingChange: setSorting,
    getSortedRowModel: getSortedRowModel(),
    onColumnFiltersChange: setColumnFilters,
    getFilteredRowModel: getFilteredRowModel(),
    onRowSelectionChange: setRowSelection,
    manualPagination: !!pagination,
    pageCount: pagination && total ? Math.ceil(total / pagination.pageSize) : undefined,
    // the table sends either the new page or a function that makes it from the old one
    onPaginationChange: (updater) => {
      if (!pagination || !onPaginationChange) {
        return;
      }
      if (typeof updater === "function") {
        onPaginationChange(updater(pagination));
      } else {
        onPaginationChange(updater);
      }
    },

    state: {
      sorting,
      columnFilters,
      rowSelection,
      pagination: pagination || { pageIndex: 0, pageSize: 10 },
    },
  });

  return (
    <div className="space-y-2.5">
      <DataTableToolbar
        table={table}
        searchKey={searchKey}
        fileName={exportFilename}
        exportAllData={exportAllData}
        showExportAllOption={showExportAllOption}
        loading={loading}
      />

      <div ref={tableBoxRef} className="rounded-md border border-gray-200 bg-white dark:border-white/[0.05] dark:bg-white/[0.03] overflow-hidden">

        {/* Single Table Container with Sticky Header; height keeps the pagination below in view */}
        <div className="overflow-auto max-h-[calc(100vh-250px)] custom-scrollbar">
          <Table className="text-[13px]">
            <TableHeader className="sticky top-0 z-40 bg-gray-50 dark:bg-gray-800">
              {/* Header Row */}
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const canSort = header.column.getCanSort();
                    const isSorted = header.column.getIsSorted();
                    const widthClass = header.column.columnDef.meta?.widthClass || "";
                    const headerText = String(header.column.columnDef.header || '');
                    const alignRight = header.column.columnDef.meta?.align === "right";

                    return (
                      <TableCell
                        key={header.id}
                        isHeader
                        className={`px-3 py-2 font-semibold whitespace-nowrap text-gray-600 text-theme-xs dark:text-gray-400 ${widthClass} ${
                          headerText.includes('text-center') ? 'text-center' : alignRight ? 'text-right' : 'text-start'
                        }`}
                        style={{ 
                          minWidth: header.column.getSize(),
                          width: header.column.getSize()
                        }}
                      >
                        <div
                          className={`${
                            headerText.includes('text-center')
                              ? 'flex justify-center'
                              : alignRight
                                ? 'flex items-center justify-end space-x-2'
                                : 'flex items-center space-x-2'
                          } ${canSort ? "cursor-pointer select-none group" : ""}`}
                          onClick={
                            canSort
                              ? header.column.getToggleSortingHandler()
                              : undefined
                          }
                        >
                          <span className="transition-colors group-hover:text-gray-700 dark:group-hover:text-gray-300">
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )}
                          </span>
                          {canSort && (
                            <span className="flex flex-col gap-0.1">
                              <svg
                                className={`h-2 w-2 transition-colors ${
                                  isSorted === "asc"
                                    ? "text-primary dark:text-primary"
                                    : "text-gray-500 dark:text-gray-400"
                                }`}
                                xmlns="http://www.w3.org/2000/svg"
                                width="8"
                                height="5"
                                fill="none"
                              >
                                <path
                                  fill="currentColor"
                                  d="M4.41.585a.5.5 0 0 0-.82 0L1.05 4.213A.5.5 0 0 0 1.46 5h5.08a.5.5 0 0 0 .41-.787z"
                                />
                              </svg>
                              <svg
                                className={`h-2 w-2 transition-colors ${
                                  isSorted === "desc"
                                    ? "text-primary dark:text-primary"
                                    : "text-gray-300 dark:text-gray-400/50"
                                }`}
                                xmlns="http://www.w3.org/2000/svg"
                                width="8"
                                height="5"
                                fill="none"
                              >
                                <path
                                  fill="currentColor"
                                  d="M4.41 4.415a.5.5 0 0 1-.82 0L1.05.787A.5.5 0 0 1 1.46 0h5.08a.5.5 0 0 1 .41.787z"
                                />
                              </svg>
                            </span>
                          )}
                        </div>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
              
              {/* Filter Row - Also Sticky */}
              {table.getHeaderGroups()[0].headers.some((header) => {
                const meta = header.column.columnDef.meta;
                return header.column.getCanFilter() && meta?.filterVariant !== "none";
              }) && (
                <TableRow className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800">
                  {table.getHeaderGroups()[0].headers.map((header) => {
                    const canFilter = header.column.getCanFilter();
                    const meta = header.column.columnDef.meta ?? {};
                    const showFilter = canFilter && meta.filterVariant !== "none";

                    return (
                      <TableCell
                        key={header.id}
                        isHeader
                        className={`text-start px-3 pb-2 ${meta.widthClass || ""}`}
                        style={{ 
                          minWidth: header.column.getSize(),
                          width: header.column.getSize()
                        }}
                      >
                        {showFilter ? (
                          <Filter
                            column={header.column}
                            options={meta.filterOptions}
                            onFilterChange={stageFilter}
                            onApply={applyFilters}
                          />
                        ) : (
                          <div className="h-7"></div>
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              )}
            </TableHeader>

            <TableBody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
              {loading ? (
                <SkeletonLoader
                  columns={columns}
                  rowCount={
                    table.getRowModel().rows?.length > 0
                      ? table.getRowModel().rows.length
                      : 5
                  }
                  widthClasses={columns.map((c) => c.meta?.widthClass || "")}
                />
              ) : table.getRowModel().rows?.length ? (
                table.getRowModel().rows.map((row, rowIndex, rows) => (
                  <TableRow key={row.id} className="transition-colors hover:bg-brand-25 dark:hover:bg-white/[0.03]">
                    {row.getVisibleCells().map((cell) => {
                      const mergeBy = cell.column.columnDef.meta?.mergeBy;
                      let rowSpan = 1;
                      if (mergeBy) {
                        const key = mergeBy(row.original);
                        // the row above already shows this value
                        if (rowIndex > 0 && mergeBy(rows[rowIndex - 1].original) === key) return null;
                        while (rowIndex + rowSpan < rows.length && mergeBy(rows[rowIndex + rowSpan].original) === key) rowSpan++;
                      }
                      return (
                        <TableCell
                          key={cell.id}
                          rowSpan={rowSpan > 1 ? rowSpan : undefined}
                          className={`px-3 py-1.5 text-start text-gray-600 dark:text-gray-400 ${
                            cell.column.columnDef.meta?.widthClass || ""
                          } ${mergeBy ? "border-r border-gray-100 bg-gray-50/60 dark:border-white/[0.05] dark:bg-white/[0.02]" : ""}`}
                          style={{
                            minWidth: cell.column.getSize(),
                            width: cell.column.getSize()
                          }}
                        >
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext()
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="h-20 text-center text-gray-500 dark:text-gray-400"
                  >
                    No data found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Pagination Bottom */}
      <DataTablePagination table={table} total={total} />
    </div>
  );
}
