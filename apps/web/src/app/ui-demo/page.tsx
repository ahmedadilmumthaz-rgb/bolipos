"use client";

import {useState} from "react";
import { Banknote, BarChart3, ReceiptText } from "lucide-react";

import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardBody,
  CardFooter,
  Badge,
  statusVariant,
  Input,
  Select,
  Textarea,
  Field,
  Label,
  Table,
  TableScroll,
  TableContainer,
  THead,
  TBody,
  Tr,
  Th,
  Td,
  Modal,
  ConfirmDialog,
  Dropdown,
  DropdownItem,
  Tabs,
  FilterChip,
  EmptyState,
  Spinner,
  LoadingText,
  Skeleton,
  SkeletonRows,
  StatCard,
} from "@/components/ui";
import Pagination from "@/components/Pagination";

const demoRows = [
  { id: "1", name: "Coffee Latte", status: "completed", price: "MVR 45" },
  { id: "2", name: "Pastry Box", status: "pending", price: "MVR 120" },
  { id: "3", name: "Orange Juice", status: "refunded", price: "MVR 30" },
];

export default function UiDemoPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [tab, setTab] = useState("overview");
  const [chip, setChip] = useState("all");

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-8">
      <div>
        <h1 className="text-2xl font-bold">UI System Demo</h1>
        <p className="text-sm text-slate-500">Every primitive from <code>src/components/ui</code>.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Buttons</CardTitle>
        </CardHeader>
        <CardBody className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button variant="danger-soft">Danger Soft</Button>
            <Button variant="success">Success</Button>
            <Button variant="success-soft">Success Soft</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs">XS</Button>
            <Button size="sm">Small</Button>
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
            <Button loading>Loading</Button>
            <Button disabled>Disabled</Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Badges</CardTitle>
        </CardHeader>
        <CardBody className="flex flex-wrap gap-2">
          <Badge variant="success">Success</Badge>
          <Badge variant="warning">Warning</Badge>
          <Badge variant="danger">Danger</Badge>
          <Badge variant="pending">Pending</Badge>
          <Badge variant="info">Info</Badge>
          <Badge variant="primary">Primary</Badge>
          <Badge variant="neutral">Neutral</Badge>
          {demoRows.map((r) => (
            <Badge key={r.id} variant={statusVariant(r.status)}>{r.status}</Badge>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Form Controls</CardTitle>
        </CardHeader>
        <CardBody className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Product name" required>
            <Input placeholder="e.g. Coffee Latte" />
          </Field>
          <Field label="Category">
            <Select defaultValue="food">
              <option value="food">Food</option>
              <option value="drink">Drinks</option>
              <option value="other">Other</option>
            </Select>
          </Field>
          <Field label="Price with error" error="Price must be a positive number.">
            <Input type="number" error defaultValue="-5" />
          </Field>
          <Field label="Notes" hint="Optional internal note.">
            <Textarea rows={2} placeholder="Notes..." />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Table</CardTitle>
        </CardHeader>
        <CardBody>
          <TableContainer>
            <TableScroll>
              <Table>
                <THead>
                  <Tr>
                    <Th>Item</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Price</Th>
                  </Tr>
                </THead>
                <TBody>
                  {demoRows.map((r) => (
                    <Tr key={r.id}>
                      <Td className="font-medium">{r.name}</Td>
                      <Td><Badge variant={statusVariant(r.status)}>{r.status}</Badge></Td>
                      <Td className="text-right font-semibold">{r.price}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </TableScroll>
          </TableContainer>
          <Pagination page={1} totalPages={3} totalItems={57} onPageChange={() => {}} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Dropdown</CardTitle>
        </CardHeader>
        <CardBody>
          <Dropdown
            trigger={(open) => <Button variant="secondary">{open ? "Close" : "Open"} menu</Button>}
            panelClassName="w-56"
          >
            <DropdownItem>Edit</DropdownItem>
            <DropdownItem>Duplicate</DropdownItem>
            <DropdownItem active>Archive</DropdownItem>
            <DropdownItem className="text-red-600 hover:bg-red-50">Delete</DropdownItem>
          </Dropdown>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tabs</CardTitle>
        </CardHeader>
        <CardBody className="space-y-3">
          <Tabs
            tabs={[
              { key: "overview", label: "Overview", icon: <BarChart3 className="w-5 h-5" /> },
              { key: "sales", label: "Sales", icon: <Banknote className="w-5 h-5" /> },
              { key: "tax", label: "Tax", icon: <ReceiptText className="w-5 h-5" /> },
            ]}
            active={tab}
            onChange={setTab}
          />
          <div className="flex gap-2">
            {["all", "pending", "completed"].map((s) => (
              <FilterChip key={s} active={chip === s} onClick={() => setChip(s)}>
                {s}
              </FilterChip>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Modal & Confirm</CardTitle>
        </CardHeader>
        <CardBody className="flex flex-wrap gap-2">
          <Button onClick={() => setModalOpen(true)}>Open Modal</Button>
          <Button variant="danger" onClick={() => setConfirmOpen(true)}>Open Confirm</Button>
        </CardBody>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
        <StatCard label="Revenue" value="MVR 12,450" variant="success" />
        <StatCard label="Orders" value="128" variant="info" />
        <StatCard label="Expenses" value="MVR 3,210" variant="warning" />
        <StatCard label="Refunds" value="MVR 120" variant="danger" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Loading / Empty / Skeleton</CardTitle>
        </CardHeader>
        <CardBody className="space-y-4">
          <div className="flex items-center gap-4">
            <Spinner className="w-5 h-5" />
            <LoadingText label="Fetching data..." />
          </div>
          <EmptyState icon={<ReceiptText className="w-8 h-8" />} title="No sales found" description="Try changing your filters." />
          <SkeletonRows rows={3} />
        </CardBody>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Example modal"
        description="Esc closes, backdrop closes, footer slot for actions."
        footer={<Button onClick={() => setModalOpen(false)}>Done</Button>}
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          This modal is portaled to <code>document.body</code>, scrolls internally, and locks body scroll while open.
        </p>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => setConfirmOpen(false)}
        title="Delete item?"
        message="This action cannot be undone."
        confirmLabel="Delete"
      />
    </div>
  );
}
