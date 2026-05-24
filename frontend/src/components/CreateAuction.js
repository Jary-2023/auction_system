import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

const initialForm = {
    itemName: '',
    description: '',
    startingPrice: '',
    bidIncrement: '',
    goLiveDate: '',
    duration: '',
    status: 'active'
};

const CreateAuction = () => {
    const [form, setForm] = useState(initialForm);
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const navigate = useNavigate();

    const handleChange = (event) => {
        const { name, value } = event.target;
        setForm((prev) => ({
            ...prev,
            [name]: value
        }));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError('');

        if (!form.itemName || !form.startingPrice || !form.bidIncrement || !form.goLiveDate || !form.duration) {
            setError('Please fill all required fields.');
            return;
        }

        const payload = {
            itemName: form.itemName,
            description: form.description,
            startingPrice: parseFloat(form.startingPrice),
            bidIncrement: parseFloat(form.bidIncrement),
            goLiveDate: new Date(form.goLiveDate).toISOString(),
            duration: parseInt(form.duration, 10),
            status: form.status
        };

        setSubmitting(true);
        try {
            const response = await fetch('/api/auctions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                throw new Error('Failed to create auction');
            }

            const createdAuction = await response.json();
            navigate(`/auction/${createdAuction.id}`);
        } catch (submitError) {
            setError(submitError.message || 'Failed to create auction');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div>
            <h2>Create Auction</h2>
            <p>
                <Link to="/">Back to auctions</Link>
            </p>
            {error && <p>{error}</p>}
            <form onSubmit={handleSubmit}>
                <p>
                    <label htmlFor="itemName">Item Name</label><br />
                    <input id="itemName" name="itemName" value={form.itemName} onChange={handleChange} />
                </p>
                <p>
                    <label htmlFor="description">Description</label><br />
                    <textarea id="description" name="description" value={form.description} onChange={handleChange} />
                </p>
                <p>
                    <label htmlFor="startingPrice">Starting Price</label><br />
                    <input id="startingPrice" name="startingPrice" type="number" min="0" step="0.01" value={form.startingPrice} onChange={handleChange} />
                </p>
                <p>
                    <label htmlFor="bidIncrement">Bid Increment</label><br />
                    <input id="bidIncrement" name="bidIncrement" type="number" min="0" step="0.01" value={form.bidIncrement} onChange={handleChange} />
                </p>
                <p>
                    <label htmlFor="goLiveDate">Go Live Date</label><br />
                    <input id="goLiveDate" name="goLiveDate" type="datetime-local" value={form.goLiveDate} onChange={handleChange} />
                </p>
                <p>
                    <label htmlFor="duration">Duration (minutes)</label><br />
                    <input id="duration" name="duration" type="number" min="1" value={form.duration} onChange={handleChange} />
                </p>
                <p>
                    <label htmlFor="status">Status</label><br />
                    <select id="status" name="status" value={form.status} onChange={handleChange}>
                        <option value="active">active</option>
                        <option value="upcoming">upcoming</option>
                        <option value="closed">closed</option>
                    </select>
                </p>
                <button type="submit" disabled={submitting}>
                    {submitting ? 'Creating...' : 'Create Auction'}
                </button>
            </form>
        </div>
    );
};

export default CreateAuction;