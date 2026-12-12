<?php

namespace App\Http\Requests\sales;

use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;

// Same checks as the parts_bazar quotation form (beforeSend and AddNew)
class SaleQuotationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'quotation_date'      => ['required', 'date'],
            'memo_no'             => ['nullable', 'string', 'max:255'],
            'store_id'            => ['required', 'exists:stores,id'],
            'customer_id'         => ['required', 'exists:customers,id'],
            'mobile_no'           => ['nullable', 'string', 'max:255'],
            'car_name'            => ['nullable', 'string', 'max:255'],
            'car_no'              => ['nullable', 'string', 'max:255'],
            'overall_discount'    => ['nullable', 'numeric', 'min:0'],
            'vat_per'             => ['nullable', 'numeric', 'min:0', 'max:100'],
            'items'               => ['required', 'array', 'min:1'],
            'items.*.product_id'  => ['required', 'exists:products,id'],
            'items.*.location_id' => ['required', 'exists:locations,id'],
            'items.*.qty'         => ['required', 'numeric', 'gt:0'],
            'items.*.sell_price'  => ['required', 'numeric', 'min:0'],
            'items.*.discount'    => ['nullable', 'numeric', 'min:0'],
        ];
    }

    public function messages(): array
    {
        return [
            'quotation_date.required'      => 'Please Select Order Date!',
            'store_id.required'            => 'Please Select Store!',
            'customer_id.required'         => 'Please Select Customer!',
            'overall_discount.numeric'     => 'Overall discount must be a number!',
            'overall_discount.min'         => 'Overall discount can not be negative!',
            'vat_per.numeric'              => 'VAT (%) must be a number!',
            'vat_per.min'                  => 'VAT (%) can not be negative!',
            'vat_per.max'                  => 'VAT (%) can not be more than 100!',
            'items.required'               => 'Please add at least one Item!',
            'items.min'                    => 'Please add at least one Item!',
            'items.*.product_id.required'  => 'Please Enter Code!',
            'items.*.location_id.required' => 'Please Select Location!',
            'items.*.qty.required'         => 'Please Insert Qty!',
            'items.*.qty.gt'               => 'Please Insert Qty!',
            'items.*.sell_price.required'  => 'Please Insert Sell Price',
            'items.*.discount.min'         => 'Discount can not be negative!',
        ];
    }

    // a line discount can not be more than qty x price, and one product + location only once
    public function withValidator(Validator $validator): void
    {
        $validator->after(function ($validator) {
            $items = $this->input('items');
            if (!is_array($items)) {
                return;
            }

            $seen = [];
            foreach ($items as $index => $item) {
                $qty = (float) ($item['qty'] ?? 0);
                $price = (float) ($item['sell_price'] ?? 0);
                $discount = (float) ($item['discount'] ?? 0);
                if ($discount > $qty * $price) {
                    $validator->errors()->add("items.$index.discount", 'Discount can not be greater than the line amount!');
                }

                $key = ($item['product_id'] ?? '') . '|' . ($item['location_id'] ?? '');
                if (isset($seen[$key])) {
                    $validator->errors()->add("items.$index.product_id", 'This product is already added in the grid!');
                }
                $seen[$key] = true;
            }
        });
    }
}
