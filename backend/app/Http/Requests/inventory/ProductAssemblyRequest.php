<?php

namespace App\Http\Requests\inventory;

use App\Models\inventory\ProductAssembly;
use Illuminate\Foundation\Http\FormRequest;

// Assemble: main product + part barcodes; Disassemble: main barcode + parts with their prices
class ProductAssemblyRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $rules = [
            'type'          => ['required', 'in:1,2'],
            'entry_date'    => ['required', 'date'],
            'company_id'    => ['required', 'exists:companies,id'],
            'store_id'      => ['required', 'exists:stores,id'],
            'location_id'   => ['required', 'exists:locations,id'],
            'qty'           => ['required', 'numeric', 'gt:0'],
            'remarks'       => ['nullable', 'string', 'max:255'],
            'items'         => ['required', 'array', 'min:1'],
            'items.*.qty'   => ['required', 'numeric', 'gt:0'],
        ];

        if ($this->input('type') == ProductAssembly::ASSEMBLE) {
            $rules['product_id'] = ['required', 'exists:products,id'];
            $rules['items.*.barcode'] = ['required', 'string'];
        } else {
            $rules['barcode'] = ['required', 'string'];
            $rules['items.*.product_id'] = ['required', 'exists:products,id'];
            $rules['items.*.unit_price'] = ['required', 'numeric', 'min:0'];
        }

        return $rules;
    }

    public function messages(): array
    {
        return [
            'entry_date.required'         => 'Please Select Date',
            'company_id.required'         => 'Please Select Company First!',
            'store_id.required'           => 'Please Select Store',
            'location_id.required'        => 'Please Select Location',
            'qty.required'                => 'Please Enter Qty',
            'qty.gt'                      => 'Please Enter Qty',
            'product_id.required'         => 'Please Select Product',
            'barcode.required'            => 'Please Select Barcode',
            'items.required'              => 'Sorry! No Data in Grid.',
            'items.*.qty.required'        => 'Please Enter Qty of every part',
            'items.*.qty.gt'              => 'Please Enter Qty of every part',
            'items.*.barcode.required'    => 'Please Select Barcode of every part',
            'items.*.product_id.required' => 'Please Select Product of every part',
            'items.*.unit_price.required' => 'Please Enter Price of every part',
        ];
    }
}
